import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configuredProgressBackend } from "./progress-store.ts";
import {
  FRIEND_ATTEMPTS_PER_HOUR,
  friendCodeFromBytes,
  MAX_FRIENDS,
  normalizeFriendCode,
  normalizeFriendsState,
  type FriendRequestResult,
  type FriendRespondResult,
  type FriendsState
} from "./friends.ts";
import { ONLINE_WINDOW_MS } from "./party.ts";

/**
 * Friends storage. Local (SQLite, dev and e2e) and Supabase (migration 202610070001) apply the same rules;
 * see lib/friends.ts. Link ids, never user ids, are what the browser sees.
 */
export type FriendStore = {
  state(userId: string, displayName: string): Promise<FriendsState>;
  request(userId: string, displayName: string, code: string): Promise<{ result: FriendRequestResult; state: FriendsState }>;
  respond(userId: string, displayName: string, linkId: string, accept: boolean): Promise<{ result: FriendRespondResult; state: FriendsState }>;
  remove(userId: string, displayName: string, linkId: string): Promise<FriendsState>;
  regenerateCode(userId: string, displayName: string): Promise<FriendsState>;
};

const DEFAULT_DB_PATH = () => process.env.QUEST_CODER_DATABASE_PATH || resolve(process.cwd(), ".data/quest-coder.sqlite");
const HOUR_MS = 60 * 60 * 1000;

type Link = { id: number; requester: string; addressee: string; status: "pending" | "accepted" | "declined" };

export class LocalFriendStore implements FriendStore {
  private db: DatabaseSync;
  private now: () => Date;

  constructor(path = DEFAULT_DB_PATH(), now: () => Date = () => new Date()) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.now = now;
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS friend_players (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        friend_code TEXT NOT NULL UNIQUE,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS friend_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester TEXT NOT NULL,
        addressee TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
        created_at TEXT NOT NULL,
        responded_at TEXT,
        CHECK (requester <> addressee)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS friend_links_pair ON friend_links (min(requester, addressee), max(requester, addressee));
      CREATE TABLE IF NOT EXISTS friend_attempts (user_id TEXT NOT NULL, attempted_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS friend_attempts_user ON friend_attempts (user_id, attempted_at);
    `);
  }

  async state(userId: string, displayName: string) {
    return this.tx(() => { this.ensurePlayer(userId, displayName); return this.read(userId); });
  }

  async request(userId: string, displayName: string, code: string) {
    return this.tx(() => {
      this.ensurePlayer(userId, displayName);
      const result = this.requestInner(userId, code);
      return { result, state: this.read(userId) };
    });
  }

  async respond(userId: string, displayName: string, linkId: string, accept: boolean) {
    return this.tx(() => {
      this.ensurePlayer(userId, displayName);
      const link = this.db.prepare("SELECT id, requester, addressee, status FROM friend_links WHERE id = ? AND addressee = ? AND status = 'pending'").get(Number(linkId), userId) as Link | undefined;
      let result: FriendRespondResult = "not_found";
      if (link && !accept) {
        this.db.prepare("UPDATE friend_links SET status = 'declined', responded_at = ? WHERE id = ?").run(this.iso(), link.id);
        result = "declined";
      } else if (link) {
        if (this.acceptedCount(userId) >= MAX_FRIENDS) result = "friend_limit";
        else if (this.acceptedCount(link.requester) >= MAX_FRIENDS) result = "their_limit";
        else {
          this.db.prepare("UPDATE friend_links SET status = 'accepted', responded_at = ? WHERE id = ?").run(this.iso(), link.id);
          result = "accepted";
        }
      }
      return { result, state: this.read(userId) };
    });
  }

  async remove(userId: string, displayName: string, linkId: string) {
    return this.tx(() => {
      this.ensurePlayer(userId, displayName);
      // Your friends and your own outgoing requests. A request someone declined stays (shown to you as sent),
      // so cancelling it doesn't let you send it again straight away.
      this.db.prepare(`DELETE FROM friend_links WHERE id = ? AND (
        (status = 'accepted' AND (requester = ? OR addressee = ?)) OR (status = 'pending' AND requester = ?))`).run(Number(linkId), userId, userId, userId);
      return this.read(userId);
    });
  }

  async regenerateCode(userId: string, displayName: string) {
    return this.tx(() => {
      this.ensurePlayer(userId, displayName);
      this.db.prepare("UPDATE friend_players SET friend_code = ?, updated_at = ? WHERE user_id = ?").run(this.freshCode(), this.iso(), userId);
      return this.read(userId);
    });
  }

  private requestInner(userId: string, rawCode: string): FriendRequestResult {
    const since = new Date(this.now().getTime() - HOUR_MS).toISOString();
    this.db.prepare("DELETE FROM friend_attempts WHERE attempted_at < ?").run(new Date(this.now().getTime() - 24 * HOUR_MS).toISOString());
    const attempts = (this.db.prepare("SELECT count(*) AS n FROM friend_attempts WHERE user_id = ? AND attempted_at >= ?").get(userId, since) as { n: number }).n;
    if (attempts >= FRIEND_ATTEMPTS_PER_HOUR) return "rate_limited";
    this.db.prepare("INSERT INTO friend_attempts(user_id, attempted_at) VALUES(?, ?)").run(userId, this.iso());

    const code = normalizeFriendCode(rawCode);
    const target = code ? (this.db.prepare("SELECT user_id FROM friend_players WHERE friend_code = ?").get(code) as { user_id?: string } | undefined)?.user_id : undefined;
    if (!target) return "not_found";
    if (target === userId) return "self";

    const link = this.db.prepare("SELECT id, requester, addressee, status FROM friend_links WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)").get(userId, target, target, userId) as Link | undefined;
    if (link?.status === "accepted") return "already_friends";
    if (link?.status === "pending" && link.requester === userId) return "already_sent";
    if (link?.status === "declined" && link.requester === userId) return "already_sent";
    if (link?.status === "pending") {
      // They already asked you: this is a yes.
      if (this.acceptedCount(userId) >= MAX_FRIENDS) return "friend_limit";
      if (this.acceptedCount(target) >= MAX_FRIENDS) return "their_limit";
      this.db.prepare("UPDATE friend_links SET status = 'accepted', responded_at = ? WHERE id = ?").run(this.iso(), link.id);
      return "accepted";
    }
    if (this.usedSlots(userId) >= MAX_FRIENDS) return "friend_limit";
    if (this.acceptedCount(target) >= MAX_FRIENDS) return "their_limit";
    if (link) {
      // You had declined them; now you're asking. Turn it around.
      this.db.prepare("UPDATE friend_links SET requester = ?, addressee = ?, status = 'pending', created_at = ?, responded_at = NULL WHERE id = ?").run(userId, target, this.iso(), link.id);
    } else {
      this.db.prepare("INSERT INTO friend_links(requester, addressee, status, created_at) VALUES(?, ?, 'pending', ?)").run(userId, target, this.iso());
    }
    return "sent";
  }

  private acceptedCount(userId: string) {
    return (this.db.prepare("SELECT count(*) AS n FROM friend_links WHERE status = 'accepted' AND (requester = ? OR addressee = ?)").get(userId, userId) as { n: number }).n;
  }

  private usedSlots(userId: string) {
    return (this.db.prepare("SELECT count(*) AS n FROM friend_links WHERE (status = 'accepted' AND (requester = ? OR addressee = ?)) OR (status IN ('pending', 'declined') AND requester = ?)").get(userId, userId, userId) as { n: number }).n;
  }

  /** Creates the player's row (name + friend code) or refreshes their name. Parties use it too. */
  ensurePlayer(userId: string, displayName: string) {
    const name = displayName.trim().slice(0, 80) || "Coder";
    const row = this.db.prepare("SELECT display_name FROM friend_players WHERE user_id = ?").get(userId) as { display_name?: string } | undefined;
    if (!row) this.db.prepare("INSERT INTO friend_players(user_id, display_name, friend_code, updated_at) VALUES(?, ?, ?, ?)").run(userId, name, this.freshCode(), this.iso());
    else if (row.display_name !== name) this.db.prepare("UPDATE friend_players SET display_name = ? WHERE user_id = ?").run(name, userId);
  }

  private freshCode(): string {
    for (let i = 0; i < 20; i += 1) {
      const code = friendCodeFromBytes(randomBytes(8));
      if (!this.db.prepare("SELECT 1 FROM friend_players WHERE friend_code = ?").get(code)) return code;
    }
    throw new Error("could not allocate a friend code");
  }

  private read(userId: string): FriendsState {
    const code = (this.db.prepare("SELECT friend_code FROM friend_players WHERE user_id = ?").get(userId) as { friend_code: string }).friend_code;
    // XP comes from the progress table and "online" from party presence, when those tables exist.
    const hasProgress = Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'progress'").get());
    const hasPresence = Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'player_presence'").get());
    const onlineSince = new Date(this.now().getTime() - ONLINE_WINDOW_MS).toISOString();
    const rows = this.db.prepare(`
      SELECT l.id, l.requester, l.status, l.created_at, l.responded_at, p.display_name AS name, ${hasProgress ? "pr.payload" : "NULL AS payload"},
        ${hasPresence ? "(pp.last_seen_at IS NOT NULL AND pp.last_seen_at >= ?)" : "(0 AND ? IS NOT NULL)"} AS online
      FROM friend_links l
      JOIN friend_players p ON p.user_id = CASE WHEN l.requester = ? THEN l.addressee ELSE l.requester END
      ${hasProgress ? "LEFT JOIN progress pr ON pr.token_hash = p.user_id" : ""}
      ${hasPresence ? "LEFT JOIN player_presence pp ON pp.user_id = p.user_id" : ""}
      WHERE (l.requester = ? OR l.addressee = ?)
      ORDER BY l.id DESC LIMIT 300`).all(onlineSince, userId, userId, userId) as Array<{ id: number; requester: string; status: string; created_at: string; responded_at: string | null; name: string; payload: string | null; online: number }>;
    const state: FriendsState = { code, friends: [], incoming: [], outgoing: [] };
    for (const row of rows) {
      const xp = xpFrom(row.payload);
      if (row.status === "accepted") state.friends.push({ id: String(row.id), name: row.name, xp, since: row.responded_at ?? row.created_at, online: row.online === 1 });
      else if (row.requester === userId) state.outgoing.push({ id: String(row.id), name: row.name, xp, at: row.created_at });
      else if (row.status === "pending") state.incoming.push({ id: String(row.id), name: row.name, xp, at: row.created_at });
    }
    state.friends.sort((a, b) => a.name.localeCompare(b.name));
    return state;
  }

  private iso() { return this.now().toISOString(); }

  private tx<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = operation(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
}

function xpFrom(payload: string | null): number {
  if (!payload) return 0;
  try { const xp = Number(JSON.parse(payload)?.rewards?.xp); return Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0; } catch { return 0; }
}

type SupabaseRpcClient = Pick<SupabaseClient, "schema">;

export class SupabaseFriendStore implements FriendStore {
  private client: SupabaseRpcClient;

  constructor(client: SupabaseRpcClient) {
    this.client = client;
  }

  async state(userId: string, displayName: string) {
    return normalizeFriendsState(await this.rpc("quest_coder_friends_state", { p_user_id: userId, p_display_name: displayName }));
  }

  async request(userId: string, displayName: string, code: string) {
    const value = asObject(await this.rpc("quest_coder_friend_request", { p_user_id: userId, p_display_name: displayName, p_code: normalizeFriendCode(code) }));
    return { result: String(value.result) as FriendRequestResult, state: normalizeFriendsState(value.state) };
  }

  async respond(userId: string, displayName: string, linkId: string, accept: boolean) {
    const id = Number(linkId);
    const value = asObject(await this.rpc("quest_coder_friend_respond", { p_user_id: userId, p_display_name: displayName, p_link_id: Number.isSafeInteger(id) ? id : -1, p_accept: accept }));
    return { result: String(value.result) as FriendRespondResult, state: normalizeFriendsState(value.state) };
  }

  async remove(userId: string, displayName: string, linkId: string) {
    const id = Number(linkId);
    return normalizeFriendsState(await this.rpc("quest_coder_friend_remove", { p_user_id: userId, p_display_name: displayName, p_link_id: Number.isSafeInteger(id) ? id : -1 }));
  }

  async regenerateCode(userId: string, displayName: string) {
    return normalizeFriendsState(await this.rpc("quest_coder_friend_regenerate_code", { p_user_id: userId, p_display_name: displayName }));
  }

  private async rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.client.schema("quest_coder").rpc(name, args);
    if (error) throw new Error(`Supabase friends RPC ${name} failed: ${error.message}`);
    return data;
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

let selected: FriendStore | null = null;

export async function getFriendStore(): Promise<FriendStore> {
  if (selected) return selected;
  if (configuredProgressBackend() === "local") selected = new LocalFriendStore();
  else {
    const { createClient } = await import("@supabase/supabase-js");
    selected = new SupabaseFriendStore(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }));
  }
  return selected;
}
