import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DraftRow, DraftStage } from "./party-draft.ts";
import { configuredProgressBackend } from "./progress-store.ts";

/**
 * Party START draft storage: one draft per party (a JSON row; stage + round kept as columns for compare-and-set)
 * and this round's picks. Local SQLite or Supabase tables (migration 202610110001, service_role only).
 * The rules live in lib/party-draft.ts and lib/party-draft-service.ts.
 */
export type DraftStore = {
  get(partyId: string): Promise<{ row: DraftRow; picks: Record<string, string> } | null>;
  /** Replaces any earlier draft of this party. */
  create(row: DraftRow): Promise<void>;
  pick(partyId: string, round: number, userId: string, quest: string): Promise<void>;
  /** Compare-and-set on (stage, round): true if this call won and wrote `next`. */
  advance(partyId: string, from: { stage: DraftStage; round: number }, next: DraftRow): Promise<boolean>;
  remove(partyId: string): Promise<void>;
};

const DEFAULT_DB_PATH = () => process.env.QUEST_CODER_DATABASE_PATH || resolve(process.cwd(), ".data/quest-coder.sqlite");
const parse = (raw: unknown): DraftRow | null => {
  try { const v = typeof raw === "string" ? JSON.parse(raw) : raw; return v && typeof v === "object" ? v as DraftRow : null; } catch { return null; }
};

export class LocalDraftStore implements DraftStore {
  private db: DatabaseSync;
  constructor(path = DEFAULT_DB_PATH()) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS party_drafts (party_id TEXT PRIMARY KEY, stage TEXT NOT NULL, round INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS party_draft_picks (party_id TEXT NOT NULL, round INTEGER NOT NULL, user_id TEXT NOT NULL, quest_id TEXT NOT NULL, PRIMARY KEY (party_id, round, user_id));
    `);
  }

  async get(partyId: string) {
    const r = this.db.prepare("SELECT data FROM party_drafts WHERE party_id = ?").get(partyId) as { data: string } | undefined;
    const row = r ? parse(r.data) : null;
    if (!row) return null;
    const picks = this.db.prepare("SELECT user_id, quest_id FROM party_draft_picks WHERE party_id = ? AND round = ?").all(partyId, row.round) as Array<{ user_id: string; quest_id: string }>;
    return { row, picks: Object.fromEntries(picks.map((p) => [p.user_id, p.quest_id])) };
  }

  async create(row: DraftRow) {
    this.db.prepare("DELETE FROM party_draft_picks WHERE party_id = ?").run(row.partyId);
    this.db.prepare("INSERT INTO party_drafts(party_id, stage, round, data) VALUES(?, ?, ?, ?) ON CONFLICT(party_id) DO UPDATE SET stage = excluded.stage, round = excluded.round, data = excluded.data")
      .run(row.partyId, row.stage, row.round, JSON.stringify(row));
  }

  async pick(partyId: string, round: number, userId: string, quest: string) {
    this.db.prepare("INSERT INTO party_draft_picks(party_id, round, user_id, quest_id) VALUES(?, ?, ?, ?) ON CONFLICT(party_id, round, user_id) DO UPDATE SET quest_id = excluded.quest_id")
      .run(partyId, round, userId, quest);
  }

  async advance(partyId: string, from: { stage: DraftStage; round: number }, next: DraftRow) {
    const changed = this.db.prepare("UPDATE party_drafts SET stage = ?, round = ?, data = ? WHERE party_id = ? AND stage = ? AND round = ?")
      .run(next.stage, next.round, JSON.stringify(next), partyId, from.stage, from.round).changes;
    return Number(changed) === 1;
  }

  async remove(partyId: string) {
    this.db.prepare("DELETE FROM party_draft_picks WHERE party_id = ?").run(partyId);
    this.db.prepare("DELETE FROM party_drafts WHERE party_id = ?").run(partyId);
  }
}

type Client = SupabaseClient;
export class SupabaseDraftStore implements DraftStore {
  private client: Client;
  constructor(client: Client) { this.client = client; }
  private t(table: string) { return this.client.schema("quest_coder").from(table); }
  private check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(`Supabase draft query failed: ${res.error.message}`);
    return res.data;
  }

  async get(partyId: string) {
    const r = this.check(await this.t("party_drafts").select("data").eq("party_id", partyId).maybeSingle()) as { data: unknown } | null;
    const row = r ? parse(r.data) : null;
    if (!row) return null;
    const picks = this.check(await this.t("party_draft_picks").select("user_id, quest_id").eq("party_id", partyId).eq("round", row.round)) as Array<{ user_id: string; quest_id: string }>;
    return { row, picks: Object.fromEntries(picks.map((p) => [p.user_id, p.quest_id])) };
  }

  async create(row: DraftRow) {
    // Picks cascade from the draft row.
    this.check(await this.t("party_drafts").delete().eq("party_id", row.partyId));
    this.check(await this.t("party_drafts").insert({ party_id: row.partyId, stage: row.stage, round: row.round, data: row }));
  }

  async pick(partyId: string, round: number, userId: string, quest: string) {
    this.check(await this.t("party_draft_picks").upsert({ party_id: partyId, round, user_id: userId, quest_id: quest }));
  }

  async advance(partyId: string, from: { stage: DraftStage; round: number }, next: DraftRow) {
    const rows = this.check(await this.t("party_drafts").update({ stage: next.stage, round: next.round, data: next })
      .eq("party_id", partyId).eq("stage", from.stage).eq("round", from.round).select("party_id")) as unknown[];
    return rows.length === 1;
  }

  async remove(partyId: string) {
    this.check(await this.t("party_drafts").delete().eq("party_id", partyId));
  }
}

let selected: DraftStore | null = null;
export async function getDraftStore(): Promise<DraftStore> {
  if (selected) return selected;
  if (configuredProgressBackend() === "local") selected = new LocalDraftStore();
  else {
    const { createClient } = await import("@supabase/supabase-js");
    selected = new SupabaseDraftStore(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }));
  }
  return selected;
}
