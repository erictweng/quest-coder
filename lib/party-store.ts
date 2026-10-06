import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LocalFriendStore } from "./friends-store.ts";
import {
  INVITE_TTL_MS, LOBBY_DROP_MS, NOTICE_MS, ONLINE_WINDOW_MS, PARTY_SIZE,
  inboxTopic, normalizePartyState, partyTopic,
  type PartyAction, type PartyResult, type PartyState
} from "./party.ts";
import { configuredProgressBackend } from "./progress-store.ts";

/**
 * Party storage (C2). Every call also counts as a heartbeat (presence) and tidies the caller's party (expired
 * invites, lobby members offline too long). Results carry the Realtime topics to ping (lib/realtime.ts).
 * `allowedRegions`: regions this player may pick as leader (the route works them out from their progress).
 */
export type PartyOutcome = { result: PartyResult; state: PartyState; topics: string[] };

export type PartyStore = {
  state(userId: string, displayName: string): Promise<PartyOutcome>;
  act(userId: string, displayName: string, action: PartyAction, allowedRegions: string[]): Promise<PartyOutcome>;
};

const DEFAULT_DB_PATH = () => process.env.QUEST_CODER_DATABASE_PATH || resolve(process.cwd(), ".data/quest-coder.sqlite");

type MemberRow = { id: number; party_id: string; user_id: string; ready: number; joined_at: string };
type PartyRow = { id: string; leader: string; region: string | null; notice: string | null; notice_at: string | null };

export class LocalPartyStore implements PartyStore {
  private db: DatabaseSync;
  private friends: LocalFriendStore;
  private now: () => Date;

  constructor(path = DEFAULT_DB_PATH(), now: () => Date = () => new Date()) {
    mkdirSync(dirname(path), { recursive: true });
    this.friends = new LocalFriendStore(path, now);
    this.db = new DatabaseSync(path);
    this.now = now;
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS player_presence (user_id TEXT PRIMARY KEY, inbox_key TEXT NOT NULL UNIQUE, last_seen_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS parties (id TEXT PRIMARY KEY, leader TEXT NOT NULL, region TEXT, notice TEXT, notice_at TEXT, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS party_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL UNIQUE,
        ready INTEGER NOT NULL DEFAULT 0,
        joined_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS party_invites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
        from_user TEXT NOT NULL,
        to_user TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        UNIQUE (party_id, to_user)
      );
      PRAGMA foreign_keys=ON;
    `);
  }

  async state(userId: string, displayName: string): Promise<PartyOutcome> {
    this.friends.ensurePlayer(userId, displayName);
    return this.tx(() => {
      const topics = this.touch(userId);
      return { result: "ok", state: this.read(userId), topics };
    });
  }

  async act(userId: string, displayName: string, action: PartyAction, allowedRegions: string[]): Promise<PartyOutcome> {
    this.friends.ensurePlayer(userId, displayName);
    return this.tx(() => {
      const topics = new Set(this.touch(userId));
      const result = this.apply(userId, action, allowedRegions, topics);
      return { result, state: this.read(userId), topics: [...topics] };
    });
  }

  private apply(me: string, action: PartyAction, allowedRegions: string[], topics: Set<string>): PartyResult {
    const mine = this.memberOf(me);
    const party = mine ? this.party(mine.party_id) : null;
    const name = (user: string) => (this.db.prepare("SELECT display_name FROM friend_players WHERE user_id = ?").get(user) as { display_name?: string } | undefined)?.display_name ?? "A player";
    switch (action.action) {
      case "invite": {
        const link = this.db.prepare("SELECT requester, addressee FROM friend_links WHERE id = ? AND status = 'accepted' AND (requester = ? OR addressee = ?)").get(Number(action.friend), me, me) as { requester: string; addressee: string } | undefined;
        if (!link) return "not_friend";
        const target = link.requester === me ? link.addressee : link.requester;
        let partyId = mine?.party_id;
        if (partyId && this.memberOf(target)?.party_id === partyId) return "already_member";
        if (!partyId) {
          partyId = randomUUID();
          this.db.prepare("INSERT INTO parties(id, leader, created_at) VALUES(?, ?, ?)").run(partyId, me, this.iso());
          this.db.prepare("INSERT INTO party_members(party_id, user_id, joined_at) VALUES(?, ?, ?)").run(partyId, me, this.iso());
        }
        topics.add(partyTopic(partyId));
        topics.add(inboxTopic(this.inbox(target)));
        const expires = new Date(this.now().getTime() + INVITE_TTL_MS).toISOString();
        const existing = this.db.prepare("SELECT id FROM party_invites WHERE party_id = ? AND to_user = ?").get(partyId, target) as { id?: number } | undefined;
        if (existing?.id) {
          this.db.prepare("UPDATE party_invites SET expires_at = ?, from_user = ? WHERE id = ?").run(expires, me, existing.id);
          return "already_invited";
        }
        if (this.count("party_members", partyId) + this.count("party_invites", partyId) >= PARTY_SIZE) return "full";
        this.db.prepare("INSERT INTO party_invites(party_id, from_user, to_user, expires_at) VALUES(?, ?, ?, ?)").run(partyId, me, target, expires);
        return "invited";
      }
      case "cancel_invite": {
        if (!mine) return "not_in_party";
        const invite = this.db.prepare("SELECT id, to_user FROM party_invites WHERE id = ? AND party_id = ?").get(Number(action.id), mine.party_id) as { id: number; to_user: string } | undefined;
        if (!invite) return "not_found";
        this.db.prepare("DELETE FROM party_invites WHERE id = ?").run(invite.id);
        topics.add(partyTopic(mine.party_id));
        topics.add(inboxTopic(this.inbox(invite.to_user)));
        return "ok";
      }
      case "join":
      case "decline": {
        const invite = this.db.prepare("SELECT id, party_id, expires_at FROM party_invites WHERE id = ? AND to_user = ?").get(Number(action.id), me) as { id: number; party_id: string; expires_at: string } | undefined;
        if (!invite) return "not_found";
        topics.add(partyTopic(invite.party_id));
        this.db.prepare("DELETE FROM party_invites WHERE id = ?").run(invite.id);
        if (action.action === "decline") return "declined";
        if (invite.expires_at < this.iso()) return "expired";
        this.tidy(invite.party_id, topics);
        if (!this.party(invite.party_id)) return "expired";
        if (mine?.party_id === invite.party_id) return "joined";
        if (this.count("party_members", invite.party_id) >= PARTY_SIZE) return "full";
        if (mine) this.leave(me, mine.party_id, `${name(me)} joined another party.`, topics);
        this.db.prepare("INSERT INTO party_members(party_id, user_id, joined_at) VALUES(?, ?, ?)").run(invite.party_id, me, this.iso());
        this.changed(invite.party_id, `${name(me)} joined the party.`);
        return "joined";
      }
      case "leave": {
        if (!mine) return "not_in_party";
        topics.add(partyTopic(mine.party_id));
        this.leave(me, mine.party_id, `${name(me)} left the party.`, topics);
        return "ok";
      }
      case "kick": {
        if (!mine || !party) return "not_in_party";
        if (party.leader !== me) return "not_leader";
        const target = this.db.prepare("SELECT user_id FROM party_members WHERE id = ? AND party_id = ?").get(Number(action.member), mine.party_id) as { user_id?: string } | undefined;
        if (!target?.user_id || target.user_id === me) return "not_found";
        topics.add(partyTopic(mine.party_id));
        topics.add(inboxTopic(this.inbox(target.user_id)));
        this.leave(target.user_id, mine.party_id, `${name(target.user_id)} was removed from the party.`, topics);
        return "ok";
      }
      case "ready": {
        if (!mine) return "not_in_party";
        this.db.prepare("UPDATE party_members SET ready = ? WHERE id = ?").run(action.ready ? 1 : 0, mine.id);
        topics.add(partyTopic(mine.party_id));
        return "ok";
      }
      case "region": {
        if (!mine || !party) return "not_in_party";
        if (party.leader !== me) return "not_leader";
        if (!allowedRegions.includes(action.region)) return "unknown_region";
        this.db.prepare("UPDATE parties SET region = ? WHERE id = ?").run(action.region, party.id);
        this.changed(party.id, null);
        topics.add(partyTopic(party.id));
        for (const invite of this.db.prepare("SELECT to_user FROM party_invites WHERE party_id = ?").all(party.id) as Array<{ to_user: string }>) topics.add(inboxTopic(this.inbox(invite.to_user)));
        return "ok";
      }
    }
  }

  /** Heartbeat + tidy the caller's party. Returns topics to ping if anything changed. */
  private touch(userId: string): string[] {
    const existing = this.db.prepare("SELECT 1 FROM player_presence WHERE user_id = ?").get(userId);
    if (existing) this.db.prepare("UPDATE player_presence SET last_seen_at = ? WHERE user_id = ?").run(this.iso(), userId);
    else this.db.prepare("INSERT INTO player_presence(user_id, inbox_key, last_seen_at) VALUES(?, ?, ?)").run(userId, randomBytes(18).toString("base64url"), this.iso());
    this.db.prepare("DELETE FROM party_invites WHERE expires_at < ?").run(this.iso());
    const topics = new Set<string>();
    const mine = this.memberOf(userId);
    if (mine) this.tidy(mine.party_id, topics);
    return [...topics];
  }

  /** Drop lobby members not seen for LOBBY_DROP_MS. */
  private tidy(partyId: string, topics: Set<string>) {
    const cutoff = new Date(this.now().getTime() - LOBBY_DROP_MS).toISOString();
    const gone = this.db.prepare(`SELECT m.user_id, f.display_name AS name FROM party_members m
      LEFT JOIN player_presence p ON p.user_id = m.user_id LEFT JOIN friend_players f ON f.user_id = m.user_id
      WHERE m.party_id = ? AND (p.last_seen_at IS NULL OR p.last_seen_at < ?)`).all(partyId, cutoff) as Array<{ user_id: string; name: string | null }>;
    for (const member of gone) {
      topics.add(partyTopic(partyId));
      this.leave(member.user_id, partyId, `${member.name ?? "A player"} was offline for 2 minutes and left the party.`, topics);
    }
  }

  private leave(userId: string, partyId: string, notice: string, topics: Set<string>) {
    this.db.prepare("DELETE FROM party_members WHERE user_id = ? AND party_id = ?").run(userId, partyId);
    const next = this.db.prepare("SELECT user_id FROM party_members WHERE party_id = ? ORDER BY joined_at, id LIMIT 1").get(partyId) as { user_id?: string } | undefined;
    if (!next?.user_id) {
      for (const invite of this.db.prepare("SELECT to_user FROM party_invites WHERE party_id = ?").all(partyId) as Array<{ to_user: string }>) topics.add(inboxTopic(this.inbox(invite.to_user)));
      this.db.prepare("DELETE FROM parties WHERE id = ?").run(partyId);
      this.db.prepare("DELETE FROM party_invites WHERE party_id = ?").run(partyId);
      return;
    }
    const party = this.party(partyId);
    if (party?.leader === userId) this.db.prepare("UPDATE parties SET leader = ? WHERE id = ?").run(next.user_id, partyId);
    this.changed(partyId, notice);
  }

  /** The lineup or region changed: READY starts over. */
  private changed(partyId: string, notice: string | null) {
    this.db.prepare("UPDATE party_members SET ready = 0 WHERE party_id = ?").run(partyId);
    if (notice) this.db.prepare("UPDATE parties SET notice = ?, notice_at = ? WHERE id = ?").run(notice, this.iso(), partyId);
  }

  private read(userId: string): PartyState {
    const inbox = this.inbox(userId);
    const onlineSince = new Date(this.now().getTime() - ONLINE_WINDOW_MS).toISOString();
    const hasProgress = Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'progress'").get());
    const xp = (user: string) => {
      if (!hasProgress) return 0;
      const row = this.db.prepare("SELECT payload FROM progress WHERE token_hash = ?").get(user) as { payload?: string } | undefined;
      try { const n = Number(JSON.parse(row?.payload ?? "{}")?.rewards?.xp); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; } catch { return 0; }
    };
    const mine = this.memberOf(userId);
    const party = mine ? this.party(mine.party_id) : null;
    const state: PartyState = { inbox, party: null, incoming: [] };
    if (party) {
      const members = this.db.prepare(`SELECT m.id, m.user_id, m.ready, f.display_name AS name, p.last_seen_at FROM party_members m
        LEFT JOIN friend_players f ON f.user_id = m.user_id LEFT JOIN player_presence p ON p.user_id = m.user_id
        WHERE m.party_id = ? ORDER BY m.joined_at, m.id`).all(party.id) as Array<{ id: number; user_id: string; ready: number; name: string | null; last_seen_at: string | null }>;
      const invites = this.db.prepare(`SELECT i.id, f.display_name AS name, i.expires_at FROM party_invites i LEFT JOIN friend_players f ON f.user_id = i.to_user
        WHERE i.party_id = ? ORDER BY i.id`).all(party.id) as Array<{ id: number; name: string | null; expires_at: string }>;
      state.party = {
        id: party.id,
        region: party.region,
        notice: party.notice && party.notice_at && party.notice_at >= new Date(this.now().getTime() - NOTICE_MS).toISOString() ? party.notice : null,
        members: members.map((m) => ({ id: String(m.id), name: m.name ?? "Player", xp: xp(m.user_id), leader: m.user_id === party.leader, ready: m.ready === 1, online: Boolean(m.last_seen_at && m.last_seen_at >= onlineSince), you: m.user_id === userId })),
        invites: invites.map((i) => ({ id: String(i.id), name: i.name ?? "Player", expiresAt: i.expires_at }))
      };
    }
    const incoming = this.db.prepare(`SELECT i.id, f.display_name AS from_name, p.region, (SELECT count(*) FROM party_members m WHERE m.party_id = i.party_id) AS members, i.expires_at
      FROM party_invites i JOIN parties p ON p.id = i.party_id LEFT JOIN friend_players f ON f.user_id = i.from_user
      WHERE i.to_user = ? ORDER BY i.id DESC`).all(userId) as Array<{ id: number; from_name: string | null; region: string | null; members: number; expires_at: string }>;
    state.incoming = incoming.map((i) => ({ id: String(i.id), from: i.from_name ?? "A friend", region: i.region, seats: Math.max(0, PARTY_SIZE - i.members), expiresAt: i.expires_at }));
    return state;
  }

  private inbox(userId: string): string {
    const row = this.db.prepare("SELECT inbox_key FROM player_presence WHERE user_id = ?").get(userId) as { inbox_key?: string } | undefined;
    if (row?.inbox_key) return row.inbox_key;
    const key = randomBytes(18).toString("base64url");
    // Never seen: an old timestamp so a fresh row doesn't count as online.
    this.db.prepare("INSERT INTO player_presence(user_id, inbox_key, last_seen_at) VALUES(?, ?, ?)").run(userId, key, "1970-01-01T00:00:00.000Z");
    return key;
  }

  private memberOf(userId: string) { return this.db.prepare("SELECT id, party_id, user_id, ready, joined_at FROM party_members WHERE user_id = ?").get(userId) as MemberRow | undefined; }
  private party(id: string) { return this.db.prepare("SELECT id, leader, region, notice, notice_at FROM parties WHERE id = ?").get(id) as PartyRow | undefined; }
  private count(table: "party_members" | "party_invites", partyId: string) { return (this.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE party_id = ?`).get(partyId) as { n: number }).n; }
  private iso() { return this.now().toISOString(); }
  private tx<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = operation(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
}

type SupabaseRpcClient = Pick<SupabaseClient, "schema">;

export class SupabasePartyStore implements PartyStore {
  private client: SupabaseRpcClient;

  constructor(client: SupabaseRpcClient) {
    this.client = client;
  }

  async state(userId: string, displayName: string) {
    return this.call(userId, displayName, { action: "state" }, []);
  }

  async act(userId: string, displayName: string, action: PartyAction, allowedRegions: string[]) {
    return this.call(userId, displayName, action, allowedRegions);
  }

  private async call(userId: string, displayName: string, action: PartyAction | { action: "state" }, allowedRegions: string[]): Promise<PartyOutcome> {
    const { data, error } = await this.client.schema("quest_coder").rpc("quest_coder_party", { p_user_id: userId, p_display_name: displayName, p_action: action, p_allowed_regions: allowedRegions });
    if (error) throw new Error(`Supabase party RPC failed: ${error.message}`);
    const value = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    return {
      result: (typeof value.result === "string" ? value.result : "ok") as PartyResult,
      state: normalizePartyState(value.state),
      topics: Array.isArray(value.topics) ? value.topics.filter((t): t is string => typeof t === "string").slice(0, 10) : []
    };
  }
}

let selected: PartyStore | null = null;

export async function getPartyStore(): Promise<PartyStore> {
  if (selected) return selected;
  if (configuredProgressBackend() === "local") selected = new LocalPartyStore();
  else {
    const { createClient } = await import("@supabase/supabase-js");
    selected = new SupabasePartyStore(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }));
  }
  return selected;
}
