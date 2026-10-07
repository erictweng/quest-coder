import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PingKind } from "./party-boss.ts";
import { configuredProgressBackend } from "./progress-store.ts";

/**
 * Party Assist storage: one shared-editor room per claimed quest (Yjs update log + the people in it). A plain data
 * layer: the rules live in lib/party-assist-service.ts. Local SQLite or Supabase tables (migration 202610130001,
 * service_role only). Rows carry user ids: server only.
 */
export type AssistPersonRow = {
  userId: string; role: "owner" | "helper"; joinedAt: string; lastSeen: string | null; awareness: string | null;
  pingLine: number | null; pingKind: PingKind | null; pingAt: string | null;
};
export type AssistRoomRow = {
  quest: string; owner: string; region: string;
  /** The owner's claim (party_claims.claimed_at) and the party lineup when the room opened: either changing ends it. */
  claimedAt: string; lineup: string; startedAt: string;
  people: AssistPersonRow[];
  head: number; updateCount: number;
};
export type AssistRoomKey = { partyId: string; quest: string };

export type AssistStore = {
  rooms(partyId: string): Promise<AssistRoomRow[]>;
  /** Opens the room with the owner in it and the seed as the first update; false if it already existed. */
  open(key: AssistRoomKey, room: { owner: string; region: string; claimedAt: string; lineup: string }, seed: string, now: Date): Promise<boolean>;
  join(key: AssistRoomKey, userId: string, role: "owner" | "helper", now: Date): Promise<void>;
  /** Takes a helper out of every room of the party. */
  dropHelper(partyId: string, userId: string): Promise<void>;
  touch(key: AssistRoomKey, userId: string, awareness: string | null, now: Date): Promise<void>;
  ping(key: AssistRoomKey, userId: string, line: number, kind: PingKind, now: Date): Promise<void>;
  /** Appends updates; returns their seqs (ascending; the last is the new head). */
  append(key: AssistRoomKey, userId: string, updates: string[]): Promise<number[]>;
  since(key: AssistRoomKey, since: number): Promise<Array<{ seq: number; data: string }>>;
  all(key: AssistRoomKey): Promise<Array<{ seq: number; data: string }>>;
  /** Replaces exactly the rows `seqs` (read and merged into `merged`) with one snapshot at the highest; see BossStore.compact. */
  compact(key: AssistRoomKey, seqs: number[], merged: string): Promise<void>;
  end(key: AssistRoomKey): Promise<void>;
};

const DEFAULT_DB_PATH = () => process.env.QUEST_CODER_DATABASE_PATH || resolve(process.cwd(), ".data/quest-coder.sqlite");
const nul = <T,>(v: unknown, f: (x: unknown) => T): T | null => (v === null || v === undefined ? null : f(v));
function personFrom(r: Record<string, unknown>): AssistPersonRow {
  return {
    userId: String(r.user_id), role: r.role === "owner" ? "owner" : "helper", joinedAt: String(r.joined_at),
    lastSeen: nul(r.last_seen, String), awareness: nul(r.awareness, String),
    pingLine: nul(r.ping_line, Number), pingKind: nul(r.ping_kind, (x) => x as PingKind), pingAt: nul(r.ping_at, String)
  };
}

export class LocalAssistStore implements AssistStore {
  private db: DatabaseSync;

  constructor(path = DEFAULT_DB_PATH()) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS party_assist (
        party_id TEXT NOT NULL, quest_id TEXT NOT NULL, owner TEXT NOT NULL, region TEXT NOT NULL, claimed_at TEXT NOT NULL,
        lineup TEXT NOT NULL, started_at TEXT NOT NULL, PRIMARY KEY (party_id, quest_id)
      );
      CREATE TABLE IF NOT EXISTS party_assist_people (
        party_id TEXT NOT NULL, quest_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL,
        last_seen TEXT, awareness TEXT, ping_line INTEGER, ping_kind TEXT, ping_at TEXT, PRIMARY KEY (party_id, quest_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS party_assist_updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, party_id TEXT NOT NULL, quest_id TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS party_assist_updates_room ON party_assist_updates (party_id, quest_id, seq);
    `);
  }

  async rooms(partyId: string): Promise<AssistRoomRow[]> {
    const rooms = this.db.prepare("SELECT * FROM party_assist WHERE party_id = ? ORDER BY started_at, quest_id").all(partyId) as Array<Record<string, unknown>>;
    const people = this.db.prepare("SELECT * FROM party_assist_people WHERE party_id = ? ORDER BY joined_at, user_id").all(partyId) as Array<Record<string, unknown>>;
    const heads = this.db.prepare("SELECT quest_id, max(seq) AS head, count(*) AS n FROM party_assist_updates WHERE party_id = ? GROUP BY quest_id").all(partyId) as Array<{ quest_id: string; head: number; n: number }>;
    return rooms.map((r) => {
      const quest = String(r.quest_id);
      const h = heads.find((x) => x.quest_id === quest);
      return {
        quest, owner: String(r.owner), region: String(r.region), claimedAt: String(r.claimed_at), lineup: String(r.lineup), startedAt: String(r.started_at),
        people: people.filter((p) => p.quest_id === quest).map(personFrom), head: Number(h?.head ?? 0), updateCount: Number(h?.n ?? 0)
      };
    });
  }

  async open(key: AssistRoomKey, room: { owner: string; region: string; claimedAt: string; lineup: string }, seed: string, now: Date) {
    return this.tx(() => {
      const created = Number(this.db.prepare("INSERT OR IGNORE INTO party_assist(party_id, quest_id, owner, region, claimed_at, lineup, started_at) VALUES(?, ?, ?, ?, ?, ?, ?)")
        .run(key.partyId, key.quest, room.owner, room.region, room.claimedAt, room.lineup, now.toISOString()).changes) === 1;
      if (!created) return false;
      // Leftovers of an earlier room on this quest go first.
      this.db.prepare("DELETE FROM party_assist_people WHERE party_id = ? AND quest_id = ?").run(key.partyId, key.quest);
      this.db.prepare("DELETE FROM party_assist_updates WHERE party_id = ? AND quest_id = ?").run(key.partyId, key.quest);
      this.db.prepare("INSERT INTO party_assist_people(party_id, quest_id, user_id, role, joined_at) VALUES(?, ?, ?, 'owner', ?)").run(key.partyId, key.quest, room.owner, now.toISOString());
      this.db.prepare("INSERT INTO party_assist_updates(party_id, quest_id, user_id, data) VALUES(?, ?, ?, ?)").run(key.partyId, key.quest, room.owner, seed);
      return true;
    });
  }

  async join(key: AssistRoomKey, userId: string, role: "owner" | "helper", now: Date) {
    this.db.prepare(`INSERT INTO party_assist_people(party_id, quest_id, user_id, role, joined_at, last_seen) VALUES(?, ?, ?, ?, ?, ?)
      ON CONFLICT(party_id, quest_id, user_id) DO UPDATE SET last_seen = excluded.last_seen`).run(key.partyId, key.quest, userId, role, now.toISOString(), now.toISOString());
  }

  async dropHelper(partyId: string, userId: string) {
    this.db.prepare("DELETE FROM party_assist_people WHERE party_id = ? AND user_id = ? AND role = 'helper'").run(partyId, userId);
  }

  async touch(key: AssistRoomKey, userId: string, awareness: string | null, now: Date) {
    if (awareness) this.db.prepare("UPDATE party_assist_people SET last_seen = ?, awareness = ? WHERE party_id = ? AND quest_id = ? AND user_id = ?").run(now.toISOString(), awareness, key.partyId, key.quest, userId);
    else this.db.prepare("UPDATE party_assist_people SET last_seen = ? WHERE party_id = ? AND quest_id = ? AND user_id = ?").run(now.toISOString(), key.partyId, key.quest, userId);
  }

  async ping(key: AssistRoomKey, userId: string, line: number, kind: PingKind, now: Date) {
    this.db.prepare("UPDATE party_assist_people SET ping_line = ?, ping_kind = ?, ping_at = ? WHERE party_id = ? AND quest_id = ? AND user_id = ?").run(line, kind, now.toISOString(), key.partyId, key.quest, userId);
  }

  async append(key: AssistRoomKey, userId: string, updates: string[]) {
    return this.tx(() => {
      const seqs: number[] = [];
      for (const data of updates) seqs.push(Number(this.db.prepare("INSERT INTO party_assist_updates(party_id, quest_id, user_id, data) VALUES(?, ?, ?, ?)").run(key.partyId, key.quest, userId, data).lastInsertRowid));
      return seqs;
    });
  }

  async since(key: AssistRoomKey, since: number) {
    return (this.db.prepare("SELECT seq, data FROM party_assist_updates WHERE party_id = ? AND quest_id = ? AND seq > ? ORDER BY seq").all(key.partyId, key.quest, since) as Array<{ seq: number; data: string }>)
      .map((r) => ({ seq: Number(r.seq), data: r.data }));
  }

  async all(key: AssistRoomKey) { return this.since(key, 0); }

  async compact(key: AssistRoomKey, seqs: number[], merged: string) {
    const keep = Math.max(0, ...seqs);
    if (!keep) return;
    this.tx(() => {
      const changed = Number(this.db.prepare("UPDATE party_assist_updates SET data = ? WHERE party_id = ? AND quest_id = ? AND seq = ?").run(merged, key.partyId, key.quest, keep).changes);
      if (!changed) return;
      const gone = seqs.filter((s) => s !== keep);
      if (gone.length) this.db.prepare(`DELETE FROM party_assist_updates WHERE party_id = ? AND quest_id = ? AND seq IN (${gone.map(() => "?").join(",")})`).run(key.partyId, key.quest, ...gone);
    });
  }

  async end(key: AssistRoomKey) {
    this.tx(() => {
      for (const table of ["party_assist", "party_assist_people", "party_assist_updates"]) this.db.prepare(`DELETE FROM ${table} WHERE party_id = ? AND quest_id = ?`).run(key.partyId, key.quest);
    });
  }

  private tx<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = operation(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
}

type Client = Pick<SupabaseClient, "schema">;

/** Supabase: direct table access with the service role (tables from migration 202610130001). */
export class SupabaseAssistStore implements AssistStore {
  private client: Client;
  constructor(client: Client) { this.client = client; }
  private t(table: string) { return this.client.schema("quest_coder").from(table); }
  private check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(`Supabase assist query failed: ${res.error.message}`);
    return res.data;
  }

  async rooms(partyId: string): Promise<AssistRoomRow[]> {
    const rooms = this.check(await this.t("party_assist").select("*").eq("party_id", partyId).order("started_at").order("quest_id")) as Array<Record<string, unknown>>;
    if (!rooms.length) return [];
    const [people, updates] = await Promise.all([
      this.t("party_assist_people").select("*").eq("party_id", partyId).order("joined_at").order("user_id"),
      // Heads per room: the log is compacted past a few hundred rows, so reading the seq column is small.
      this.t("party_assist_updates").select("quest_id, seq").eq("party_id", partyId).order("seq", { ascending: false }).limit(5000)
    ]);
    const peopleRows = this.check(people) as Array<Record<string, unknown>>;
    const seqs = this.check(updates) as Array<{ quest_id: string; seq: number }>;
    return rooms.map((r) => {
      const quest = String(r.quest_id);
      const mine = seqs.filter((s) => s.quest_id === quest);
      return {
        quest, owner: String(r.owner), region: String(r.region), claimedAt: String(r.claimed_at), lineup: String(r.lineup), startedAt: String(r.started_at),
        people: peopleRows.filter((p) => p.quest_id === quest).map(personFrom),
        head: Math.max(0, ...mine.map((s) => Number(s.seq))), updateCount: mine.length
      };
    });
  }

  async open(key: AssistRoomKey, room: { owner: string; region: string; claimedAt: string; lineup: string }, seed: string, now: Date) {
    // ON CONFLICT DO NOTHING RETURNING: a row comes back only if this call created the room.
    const created = this.check(await this.t("party_assist").upsert({
      party_id: key.partyId, quest_id: key.quest, owner: room.owner, region: room.region, claimed_at: room.claimedAt, lineup: room.lineup, started_at: now.toISOString()
    }, { onConflict: "party_id,quest_id", ignoreDuplicates: true }).select("quest_id")) as unknown[];
    if (!created.length) return false;
    this.check(await this.t("party_assist_people").insert({ party_id: key.partyId, quest_id: key.quest, user_id: room.owner, role: "owner", joined_at: now.toISOString() }));
    this.check(await this.t("party_assist_updates").insert({ party_id: key.partyId, quest_id: key.quest, user_id: room.owner, data: seed }));
    return true;
  }

  async join(key: AssistRoomKey, userId: string, role: "owner" | "helper", now: Date) {
    const existing = this.check(await this.t("party_assist_people").select("user_id").eq("party_id", key.partyId).eq("quest_id", key.quest).eq("user_id", userId).maybeSingle());
    if (existing) this.check(await this.t("party_assist_people").update({ last_seen: now.toISOString() }).eq("party_id", key.partyId).eq("quest_id", key.quest).eq("user_id", userId));
    else this.check(await this.t("party_assist_people").insert({ party_id: key.partyId, quest_id: key.quest, user_id: userId, role, joined_at: now.toISOString(), last_seen: now.toISOString() }));
  }

  async dropHelper(partyId: string, userId: string) {
    this.check(await this.t("party_assist_people").delete().eq("party_id", partyId).eq("user_id", userId).eq("role", "helper"));
  }

  async touch(key: AssistRoomKey, userId: string, awareness: string | null, now: Date) {
    this.check(await this.t("party_assist_people").update({ last_seen: now.toISOString(), ...(awareness ? { awareness } : {}) }).eq("party_id", key.partyId).eq("quest_id", key.quest).eq("user_id", userId));
  }

  async ping(key: AssistRoomKey, userId: string, line: number, kind: PingKind, now: Date) {
    this.check(await this.t("party_assist_people").update({ ping_line: line, ping_kind: kind, ping_at: now.toISOString() }).eq("party_id", key.partyId).eq("quest_id", key.quest).eq("user_id", userId));
  }

  async append(key: AssistRoomKey, userId: string, updates: string[]) {
    const rows = this.check(await this.t("party_assist_updates").insert(updates.map((data) => ({ party_id: key.partyId, quest_id: key.quest, user_id: userId, data }))).select("seq")) as Array<{ seq: number }>;
    return rows.map((r) => Number(r.seq)).sort((a, b) => a - b);
  }

  async since(key: AssistRoomKey, since: number) {
    const rows = this.check(await this.t("party_assist_updates").select("seq, data").eq("party_id", key.partyId).eq("quest_id", key.quest).gt("seq", since).order("seq").limit(1000)) as Array<{ seq: number; data: string }>;
    return rows.map((r) => ({ seq: Number(r.seq), data: r.data }));
  }

  async all(key: AssistRoomKey) { return this.since(key, 0); }

  async compact(key: AssistRoomKey, seqs: number[], merged: string) {
    const keep = Math.max(0, ...seqs);
    if (!keep) return;
    // Snapshot first, then the old rows: a reader in between sees repeats, never a hole.
    this.check(await this.t("party_assist_updates").update({ data: merged }).eq("party_id", key.partyId).eq("quest_id", key.quest).eq("seq", keep));
    const gone = seqs.filter((s) => s !== keep);
    if (gone.length) this.check(await this.t("party_assist_updates").delete().eq("party_id", key.partyId).eq("quest_id", key.quest).in("seq", gone));
  }

  async end(key: AssistRoomKey) {
    // People and updates cascade from party_assist.
    this.check(await this.t("party_assist").delete().eq("party_id", key.partyId).eq("quest_id", key.quest));
  }
}

let selected: AssistStore | null = null;
export async function getAssistStore(): Promise<AssistStore> {
  if (selected) return selected;
  if (configuredProgressBackend() === "local") selected = new LocalAssistStore();
  else {
    const { createClient } = await import("@supabase/supabase-js");
    selected = new SupabaseAssistStore(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }));
  }
  return selected;
}
