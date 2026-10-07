import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BossResult, BossStatus, PingKind } from "./party-boss.ts";
import { configuredProgressBackend } from "./progress-store.ts";

/**
 * Party boss fight storage (C4). A plain data layer: the rules live in lib/party-boss-service.ts, which reads
 * a `BossContext` (server-only: it carries user ids) and calls these small writes. Local SQLite or Supabase tables
 * (migrations 202610100001 + 202610160001, service_role only).
 */
export type BossMemberInfo = { userId: string; memberId: string; name: string };
export type BossRow = { bossId: string; region: string; status: BossStatus; result: BossResult; startedAt: string; changedBy: string | null; changedAt: string | null };
export type FighterRow = {
  userId: string; state: "joined" | "left"; joinedAt: string; lastSeen: string | null; awareness: string | null;
  pingLine: number | null; pingKind: PingKind | null; pingAt: string | null; submittedHead: number | null;
};
/** Ready room row (migration 202610160001). Valid only for its lineup + region, after the run's latest claim. */
export type GateRow = { userId: string; region: string; lineup: string; firstSeen: string; lastSeen: string; ready: boolean; skip: boolean };
export type BossContext = {
  partyId: string;
  leader: string;
  runRegion: string | null;
  members: BossMemberInfo[];
  /** userId/claimedAt: who holds the claim and since when (Assist rooms check they still match). */
  claims: Array<{ quest: string; cleared: boolean; userId: string; claimedAt: string }>;
  boss: BossRow | null;
  fighters: FighterRow[];
  votes: Array<{ target: string; voter: string }>;
  gate: GateRow[];
  head: number;
  updateCount: number;
};

export type BossStore = {
  context(userId: string): Promise<BossContext | null>;
  /** Replaces any earlier fight of this party and clears the ready room; `fighters` join (the first one seeds the code). */
  start(partyId: string, bossId: string, region: string, seed: string, fighters: string[], now: Date): Promise<number>;
  /** Ready room: write one member's whole row (upsert). */
  gateWrite(partyId: string, row: GateRow): Promise<void>;
  setFighter(partyId: string, userId: string, state: "joined" | "left", now: Date): Promise<void>;
  touch(partyId: string, userId: string, awareness: string | null, now: Date): Promise<void>;
  ping(partyId: string, userId: string, line: number, kind: PingKind, now: Date): Promise<void>;
  /** Appends updates; returns their seqs (ascending; the last is the new head). Records who changed the code. */
  append(partyId: string, userId: string, updates: string[], now: Date): Promise<number[]>;
  since(partyId: string, since: number): Promise<Array<{ seq: number; data: string }>>;
  all(partyId: string): Promise<Array<{ seq: number; data: string }>>;
  /**
   * Replaces the rows `seqs` (exactly the ones read and merged into `merged`) with one snapshot at the highest of
   * them, so the head stays put. Rows outside `seqs` (another request's append that landed meanwhile) are kept:
   * deleting by `seq < head` would lose them for good.
   */
  compact(partyId: string, seqs: number[], merged: string): Promise<void>;
  submit(partyId: string, userId: string, head: number | null): Promise<void>;
  clearSubmits(partyId: string): Promise<void>;
  /** Compare-and-set the status; true if this call changed it. */
  setStatus(partyId: string, from: BossStatus, to: BossStatus, result?: BossResult): Promise<boolean>;
  vote(partyId: string, target: string, voter: string, on: boolean): Promise<void>;
  clearVotes(partyId: string, target: string): Promise<void>;
  end(partyId: string): Promise<void>;
};

const DEFAULT_DB_PATH = () => process.env.QUEST_CODER_DATABASE_PATH || resolve(process.cwd(), ".data/quest-coder.sqlite");
const parseResult = (raw: unknown): BossResult => {
  if (!raw) return null;
  try { const v = typeof raw === "string" ? JSON.parse(raw) : raw; return v && typeof v === "object" ? v as BossResult : null; } catch { return null; }
};

export class LocalBossStore implements BossStore {
  private db: DatabaseSync;

  constructor(path = DEFAULT_DB_PATH()) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS party_boss (
        party_id TEXT PRIMARY KEY, boss_id TEXT NOT NULL, region TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'fighting',
        result TEXT, started_at TEXT NOT NULL, changed_by TEXT, changed_at TEXT
      );
      CREATE TABLE IF NOT EXISTS party_boss_fighters (
        party_id TEXT NOT NULL, user_id TEXT NOT NULL, state TEXT NOT NULL, joined_at TEXT NOT NULL, last_seen TEXT,
        awareness TEXT, ping_line INTEGER, ping_kind TEXT, ping_at TEXT, submitted_head INTEGER,
        PRIMARY KEY (party_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS party_boss_updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, party_id TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS party_boss_updates_party ON party_boss_updates (party_id, seq);
      CREATE TABLE IF NOT EXISTS party_boss_votes (party_id TEXT NOT NULL, target TEXT NOT NULL, voter TEXT NOT NULL, PRIMARY KEY (party_id, target, voter));
      CREATE TABLE IF NOT EXISTS party_boss_gate (
        party_id TEXT NOT NULL, user_id TEXT NOT NULL, region TEXT NOT NULL, lineup TEXT NOT NULL, first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL, ready INTEGER NOT NULL DEFAULT 0, skip INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (party_id, user_id)
      );
    `);
  }

  async context(userId: string): Promise<BossContext | null> {
    const hasParties = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'party_members'").get();
    if (!hasParties) return null;
    const mine = this.db.prepare("SELECT party_id FROM party_members WHERE user_id = ?").get(userId) as { party_id: string } | undefined;
    if (!mine) return null;
    const p = this.db.prepare("SELECT id, leader, run_region FROM parties WHERE id = ?").get(mine.party_id) as { id: string; leader: string; run_region: string | null } | undefined;
    if (!p) return null;
    const members = (this.db.prepare(`SELECT m.id, m.user_id, f.display_name AS name FROM party_members m LEFT JOIN friend_players f ON f.user_id = m.user_id
      WHERE m.party_id = ? ORDER BY m.joined_at, m.id`).all(p.id) as Array<{ id: number; user_id: string; name: string | null }>)
      .map((m) => ({ userId: m.user_id, memberId: String(m.id), name: m.name ?? "Player" }));
    const claims = (this.db.prepare("SELECT quest_id, cleared, user_id, claimed_at FROM party_claims WHERE party_id = ?").all(p.id) as Array<{ quest_id: string; cleared: number; user_id: string; claimed_at: string }>)
      .map((c) => ({ quest: c.quest_id, cleared: c.cleared === 1, userId: String(c.user_id), claimedAt: String(c.claimed_at) }));
    const b = this.db.prepare("SELECT * FROM party_boss WHERE party_id = ?").get(p.id) as Record<string, string | null> | undefined;
    const fighters = (this.db.prepare("SELECT * FROM party_boss_fighters WHERE party_id = ?").all(p.id) as Array<Record<string, string | number | null>>).map((f) => ({
      userId: String(f.user_id), state: f.state === "left" ? "left" as const : "joined" as const, joinedAt: String(f.joined_at),
      lastSeen: f.last_seen === null ? null : String(f.last_seen), awareness: f.awareness === null ? null : String(f.awareness),
      pingLine: f.ping_line === null ? null : Number(f.ping_line), pingKind: (f.ping_kind as PingKind | null) ?? null, pingAt: f.ping_at === null ? null : String(f.ping_at),
      submittedHead: f.submitted_head === null ? null : Number(f.submitted_head)
    }));
    const votes = this.db.prepare("SELECT target, voter FROM party_boss_votes WHERE party_id = ?").all(p.id) as Array<{ target: string; voter: string }>;
    const gate = (this.db.prepare("SELECT * FROM party_boss_gate WHERE party_id = ?").all(p.id) as Array<Record<string, string | number>>).map((g) => ({
      userId: String(g.user_id), region: String(g.region), lineup: String(g.lineup), firstSeen: String(g.first_seen), lastSeen: String(g.last_seen), ready: g.ready === 1, skip: g.skip === 1
    }));
    const head = this.db.prepare("SELECT coalesce(max(seq), 0) AS head, count(*) AS n FROM party_boss_updates WHERE party_id = ?").get(p.id) as { head: number; n: number };
    return {
      partyId: p.id, leader: p.leader, runRegion: p.run_region, members, claims,
      boss: b ? { bossId: String(b.boss_id), region: String(b.region), status: b.status as BossStatus, result: parseResult(b.result), startedAt: String(b.started_at), changedBy: b.changed_by, changedAt: b.changed_at } : null,
      fighters, votes: votes.map((v) => ({ target: v.target, voter: v.voter })), gate, head: Number(head.head), updateCount: Number(head.n)
    };
  }

  async start(partyId: string, bossId: string, region: string, seed: string, fighters: string[], now: Date) {
    return this.tx(() => {
      this.wipe(partyId);
      this.db.prepare("DELETE FROM party_boss_gate WHERE party_id = ?").run(partyId);
      this.db.prepare("INSERT INTO party_boss(party_id, boss_id, region, status, started_at) VALUES(?, ?, ?, 'fighting', ?)").run(partyId, bossId, region, now.toISOString());
      for (const user of fighters) this.db.prepare("INSERT INTO party_boss_fighters(party_id, user_id, state, joined_at, last_seen) VALUES(?, ?, 'joined', ?, ?)").run(partyId, user, now.toISOString(), now.toISOString());
      return Number(this.db.prepare("INSERT INTO party_boss_updates(party_id, user_id, data) VALUES(?, ?, ?)").run(partyId, fighters[0], seed).lastInsertRowid);
    });
  }

  async gateWrite(partyId: string, row: GateRow) {
    this.db.prepare(`INSERT INTO party_boss_gate(party_id, user_id, region, lineup, first_seen, last_seen, ready, skip) VALUES(?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(party_id, user_id) DO UPDATE SET region = excluded.region, lineup = excluded.lineup, first_seen = excluded.first_seen,
        last_seen = excluded.last_seen, ready = excluded.ready, skip = excluded.skip`)
      .run(partyId, row.userId, row.region, row.lineup, row.firstSeen, row.lastSeen, row.ready ? 1 : 0, row.skip ? 1 : 0);
  }

  async setFighter(partyId: string, userId: string, state: "joined" | "left", now: Date) {
    this.db.prepare(`INSERT INTO party_boss_fighters(party_id, user_id, state, joined_at, last_seen) VALUES(?, ?, ?, ?, ?)
      ON CONFLICT(party_id, user_id) DO UPDATE SET state = excluded.state, last_seen = CASE WHEN excluded.state = 'joined' THEN excluded.last_seen ELSE last_seen END,
        submitted_head = NULL`).run(partyId, userId, state, now.toISOString(), now.toISOString());
    this.db.prepare("DELETE FROM party_boss_votes WHERE party_id = ? AND (target = ? OR voter = ?)").run(partyId, userId, userId);
  }

  async touch(partyId: string, userId: string, awareness: string | null, now: Date) {
    if (awareness) this.db.prepare("UPDATE party_boss_fighters SET last_seen = ?, awareness = ? WHERE party_id = ? AND user_id = ?").run(now.toISOString(), awareness, partyId, userId);
    else this.db.prepare("UPDATE party_boss_fighters SET last_seen = ? WHERE party_id = ? AND user_id = ?").run(now.toISOString(), partyId, userId);
  }

  async ping(partyId: string, userId: string, line: number, kind: PingKind, now: Date) {
    this.db.prepare("UPDATE party_boss_fighters SET ping_line = ?, ping_kind = ?, ping_at = ? WHERE party_id = ? AND user_id = ?").run(line, kind, now.toISOString(), partyId, userId);
  }

  async append(partyId: string, userId: string, updates: string[], now: Date) {
    return this.tx(() => {
      const seqs: number[] = [];
      for (const data of updates) seqs.push(Number(this.db.prepare("INSERT INTO party_boss_updates(party_id, user_id, data) VALUES(?, ?, ?)").run(partyId, userId, data).lastInsertRowid));
      this.db.prepare("UPDATE party_boss SET changed_by = ?, changed_at = ? WHERE party_id = ?").run(userId, now.toISOString(), partyId);
      return seqs;
    });
  }

  async since(partyId: string, since: number) {
    return (this.db.prepare("SELECT seq, data FROM party_boss_updates WHERE party_id = ? AND seq > ? ORDER BY seq").all(partyId, since) as Array<{ seq: number; data: string }>)
      .map((r) => ({ seq: Number(r.seq), data: r.data }));
  }

  async all(partyId: string) { return this.since(partyId, 0); }

  async compact(partyId: string, seqs: number[], merged: string) {
    const keep = Math.max(0, ...seqs);
    if (!keep) return;
    this.tx(() => {
      const changed = Number(this.db.prepare("UPDATE party_boss_updates SET data = ? WHERE party_id = ? AND seq = ?").run(merged, partyId, keep).changes);
      if (!changed) return;
      const gone = seqs.filter((s) => s !== keep);
      if (gone.length) this.db.prepare(`DELETE FROM party_boss_updates WHERE party_id = ? AND seq IN (${gone.map(() => "?").join(",")})`).run(partyId, ...gone);
    });
  }

  async submit(partyId: string, userId: string, head: number | null) {
    this.db.prepare("UPDATE party_boss_fighters SET submitted_head = ? WHERE party_id = ? AND user_id = ?").run(head, partyId, userId);
  }

  async clearSubmits(partyId: string) {
    this.db.prepare("UPDATE party_boss_fighters SET submitted_head = NULL WHERE party_id = ?").run(partyId);
  }

  async setStatus(partyId: string, from: BossStatus, to: BossStatus, result?: BossResult) {
    const changes = result === undefined
      ? this.db.prepare("UPDATE party_boss SET status = ? WHERE party_id = ? AND status = ?").run(to, partyId, from).changes
      : this.db.prepare("UPDATE party_boss SET status = ?, result = ? WHERE party_id = ? AND status = ?").run(to, result === null ? null : JSON.stringify(result), partyId, from).changes;
    return Number(changes) === 1;
  }

  async vote(partyId: string, target: string, voter: string, on: boolean) {
    if (on) this.db.prepare("INSERT OR IGNORE INTO party_boss_votes(party_id, target, voter) VALUES(?, ?, ?)").run(partyId, target, voter);
    else this.db.prepare("DELETE FROM party_boss_votes WHERE party_id = ? AND target = ? AND voter = ?").run(partyId, target, voter);
  }

  async clearVotes(partyId: string, target: string) {
    this.db.prepare("DELETE FROM party_boss_votes WHERE party_id = ? AND target = ?").run(partyId, target);
  }

  async end(partyId: string) { this.tx(() => this.wipe(partyId)); }

  private wipe(partyId: string) {
    for (const table of ["party_boss", "party_boss_fighters", "party_boss_updates", "party_boss_votes"]) this.db.prepare(`DELETE FROM ${table} WHERE party_id = ?`).run(partyId);
  }

  private tx<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = operation(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
}

type Client = Pick<SupabaseClient, "schema">;

/** Supabase: direct table access with the service role (tables from migration 202610100001). */
export class SupabaseBossStore implements BossStore {
  private client: Client;
  constructor(client: Client) { this.client = client; }
  private t(table: string) { return this.client.schema("quest_coder").from(table); }
  private check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(`Supabase boss query failed: ${res.error.message}`);
    return res.data;
  }

  async context(userId: string): Promise<BossContext | null> {
    const mine = this.check(await this.t("party_members").select("party_id").eq("user_id", userId).maybeSingle()) as { party_id: string } | null;
    if (!mine) return null;
    const partyId = mine.party_id;
    const p = this.check(await this.t("parties").select("id, leader, run_region").eq("id", partyId).maybeSingle()) as { id: string; leader: string; run_region: string | null } | null;
    if (!p) return null;
    const [members, claims, boss, fighters, votes, headRow, count, gate] = await Promise.all([
      this.t("party_members").select("id, user_id, joined_at").eq("party_id", partyId).order("joined_at").order("id"),
      this.t("party_claims").select("quest_id, cleared, user_id, claimed_at").eq("party_id", partyId),
      this.t("party_boss").select("*").eq("party_id", partyId).maybeSingle(),
      this.t("party_boss_fighters").select("*").eq("party_id", partyId),
      this.t("party_boss_votes").select("target, voter").eq("party_id", partyId),
      this.t("party_boss_updates").select("seq").eq("party_id", partyId).order("seq", { ascending: false }).limit(1),
      this.t("party_boss_updates").select("seq", { count: "exact", head: true }).eq("party_id", partyId),
      this.t("party_boss_gate").select("*").eq("party_id", partyId)
    ]);
    const memberRows = this.check(members) as Array<{ id: number; user_id: string }>;
    const names = memberRows.length
      ? this.check(await this.t("players").select("user_id, display_name").in("user_id", memberRows.map((m) => m.user_id))) as Array<{ user_id: string; display_name: string }>
      : [];
    const b = this.check(boss) as Record<string, unknown> | null;
    return {
      partyId, leader: p.leader, runRegion: p.run_region,
      members: memberRows.map((m) => ({ userId: m.user_id, memberId: String(m.id), name: names.find((n) => n.user_id === m.user_id)?.display_name ?? "Player" })),
      claims: (this.check(claims) as Array<{ quest_id: string; cleared: boolean; user_id: string; claimed_at: string }>).map((c) => ({ quest: c.quest_id, cleared: c.cleared, userId: String(c.user_id), claimedAt: String(c.claimed_at) })),
      boss: b ? { bossId: String(b.boss_id), region: String(b.region), status: b.status as BossStatus, result: parseResult(b.result), startedAt: String(b.started_at), changedBy: (b.changed_by as string | null) ?? null, changedAt: (b.changed_at as string | null) ?? null } : null,
      fighters: (this.check(fighters) as Array<Record<string, unknown>>).map((f) => ({
        userId: String(f.user_id), state: f.state === "left" ? "left" as const : "joined" as const, joinedAt: String(f.joined_at),
        lastSeen: (f.last_seen as string | null) ?? null, awareness: (f.awareness as string | null) ?? null,
        pingLine: f.ping_line === null ? null : Number(f.ping_line), pingKind: (f.ping_kind as PingKind | null) ?? null, pingAt: (f.ping_at as string | null) ?? null,
        submittedHead: f.submitted_head === null || f.submitted_head === undefined ? null : Number(f.submitted_head)
      })),
      votes: (this.check(votes) as Array<{ target: string; voter: string }>),
      // Ready room rows (migration 202610160001). Until that migration is applied the table is missing: the fight
      // itself must keep working (Start anyway), so a failed read is an empty ready room; writes still fail loudly.
      gate: (gate.error ? (console.warn(`party_boss_gate unavailable: ${gate.error.message}`), []) : gate.data as Array<Record<string, unknown>>).map((g) => ({
        userId: String(g.user_id), region: String(g.region), lineup: String(g.lineup), firstSeen: String(g.first_seen), lastSeen: String(g.last_seen), ready: g.ready === true, skip: g.skip === true
      })),
      head: Number((this.check(headRow) as Array<{ seq: number }>)[0]?.seq ?? 0),
      updateCount: count.count ?? 0
    };
  }

  async start(partyId: string, bossId: string, region: string, seed: string, fighters: string[], now: Date) {
    await this.end(partyId);
    this.check(await this.t("party_boss_gate").delete().eq("party_id", partyId));
    this.check(await this.t("party_boss").insert({ party_id: partyId, boss_id: bossId, region, status: "fighting", started_at: now.toISOString() }));
    this.check(await this.t("party_boss_fighters").insert(fighters.map((user) => ({ party_id: partyId, user_id: user, state: "joined", joined_at: now.toISOString(), last_seen: now.toISOString() }))));
    const row = this.check(await this.t("party_boss_updates").insert({ party_id: partyId, user_id: fighters[0], data: seed }).select("seq").single()) as { seq: number };
    return Number(row.seq);
  }

  async gateWrite(partyId: string, row: GateRow) {
    this.check(await this.t("party_boss_gate").upsert({
      party_id: partyId, user_id: row.userId, region: row.region, lineup: row.lineup, first_seen: row.firstSeen, last_seen: row.lastSeen, ready: row.ready, skip: row.skip
    }, { onConflict: "party_id,user_id" }));
  }

  async setFighter(partyId: string, userId: string, state: "joined" | "left", now: Date) {
    const existing = this.check(await this.t("party_boss_fighters").select("user_id").eq("party_id", partyId).eq("user_id", userId).maybeSingle());
    if (existing) this.check(await this.t("party_boss_fighters").update({ state, submitted_head: null, ...(state === "joined" ? { last_seen: now.toISOString() } : {}) }).eq("party_id", partyId).eq("user_id", userId));
    else this.check(await this.t("party_boss_fighters").insert({ party_id: partyId, user_id: userId, state, joined_at: now.toISOString(), last_seen: now.toISOString() }));
    this.check(await this.t("party_boss_votes").delete().eq("party_id", partyId).or(`target.eq.${userId},voter.eq.${userId}`));
  }

  async touch(partyId: string, userId: string, awareness: string | null, now: Date) {
    this.check(await this.t("party_boss_fighters").update({ last_seen: now.toISOString(), ...(awareness ? { awareness } : {}) }).eq("party_id", partyId).eq("user_id", userId));
  }

  async ping(partyId: string, userId: string, line: number, kind: PingKind, now: Date) {
    this.check(await this.t("party_boss_fighters").update({ ping_line: line, ping_kind: kind, ping_at: now.toISOString() }).eq("party_id", partyId).eq("user_id", userId));
  }

  async append(partyId: string, userId: string, updates: string[], now: Date) {
    const rows = this.check(await this.t("party_boss_updates").insert(updates.map((data) => ({ party_id: partyId, user_id: userId, data }))).select("seq")) as Array<{ seq: number }>;
    this.check(await this.t("party_boss").update({ changed_by: userId, changed_at: now.toISOString() }).eq("party_id", partyId));
    return rows.map((r) => Number(r.seq)).sort((a, b) => a - b);
  }

  async since(partyId: string, since: number) {
    const rows = this.check(await this.t("party_boss_updates").select("seq, data").eq("party_id", partyId).gt("seq", since).order("seq").limit(1000)) as Array<{ seq: number; data: string }>;
    return rows.map((r) => ({ seq: Number(r.seq), data: r.data }));
  }

  async all(partyId: string) { return this.since(partyId, 0); }

  async compact(partyId: string, seqs: number[], merged: string) {
    const keep = Math.max(0, ...seqs);
    if (!keep) return;
    // The snapshot lands first: a reader between the two statements sees it plus old rows (harmless repeats),
    // never a log with a hole in it.
    this.check(await this.t("party_boss_updates").update({ data: merged }).eq("party_id", partyId).eq("seq", keep));
    const gone = seqs.filter((s) => s !== keep);
    if (gone.length) this.check(await this.t("party_boss_updates").delete().eq("party_id", partyId).in("seq", gone));
  }

  async submit(partyId: string, userId: string, head: number | null) {
    this.check(await this.t("party_boss_fighters").update({ submitted_head: head }).eq("party_id", partyId).eq("user_id", userId));
  }

  async clearSubmits(partyId: string) {
    this.check(await this.t("party_boss_fighters").update({ submitted_head: null }).eq("party_id", partyId));
  }

  async setStatus(partyId: string, from: BossStatus, to: BossStatus, result?: BossResult) {
    const rows = this.check(await this.t("party_boss").update({ status: to, ...(result === undefined ? {} : { result }) }).eq("party_id", partyId).eq("status", from).select("party_id")) as unknown[];
    return rows.length === 1;
  }

  async vote(partyId: string, target: string, voter: string, on: boolean) {
    if (on) this.check(await this.t("party_boss_votes").upsert({ party_id: partyId, target, voter }, { ignoreDuplicates: true }));
    else this.check(await this.t("party_boss_votes").delete().eq("party_id", partyId).eq("target", target).eq("voter", voter));
  }

  async clearVotes(partyId: string, target: string) {
    this.check(await this.t("party_boss_votes").delete().eq("party_id", partyId).eq("target", target));
  }

  async end(partyId: string) {
    // Fighters, updates and votes cascade from party_boss.
    this.check(await this.t("party_boss").delete().eq("party_id", partyId));
  }
}

let selected: BossStore | null = null;
export async function getBossStore(): Promise<BossStore> {
  if (selected) return selected;
  if (configuredProgressBackend() === "local") selected = new LocalBossStore();
  else {
    const { createClient } = await import("@supabase/supabase-js");
    selected = new SupabaseBossStore(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }));
  }
  return selected;
}
