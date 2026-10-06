import { everyoneReady, PARTY_MESSAGES, partyTopic, questKey, type PartyResult } from "./party.ts";
import { FIGHTER_COLORS } from "./party-boss.ts";
import type { BossContext } from "./party-boss-store.ts";
import {
  DEAL_MS, DRAFT_SHOW_MS, newDraft, resolveRound, roundDue,
  type DraftMode, type DraftRow, type DraftView, type Rng
} from "./party-draft.ts";
import type { DraftStore } from "./party-draft-store.ts";
import type { PartyStore } from "./party-store.ts";

/** The lineup (server only, user ids): the boss store's party context. */
export type Lineup = Pick<BossContext, "partyId" | "leader" | "members" | "runRegion">;
export type DraftResult = PartyResult;

export type DraftDeps = {
  drafts: DraftStore;
  party: Pick<PartyStore, "state" | "act">;
  lineup: (userId: string) => Promise<Lineup | null>;
  /** The region's quests (not the boss), in order. */
  questsOf: (region: string) => string[];
  /** A new questline ends any boss fight. */
  endBoss?: (partyId: string) => Promise<void>;
  now?: () => Date;
  rng?: Rng;
};

const active = (row: DraftRow | null | undefined) => Boolean(row && (row.stage === "pick" || row.stage === "resolving"));

export class DraftService {
  private d: DraftDeps;
  private now: () => Date;
  private rng: Rng;
  constructor(deps: DraftDeps) {
    this.d = deps;
    this.now = deps.now ?? (() => new Date());
    this.rng = deps.rng ?? Math.random;
  }

  /** Is a pick under way for this party (blocks READY/region/claim changes)? */
  async busy(partyId: string) { return active((await this.d.drafts.get(partyId))?.row); }

  /** The leader presses START: checks like the questline START, then the countdown and the pick (or the deal). */
  async start(userId: string, displayName: string, mode: DraftMode): Promise<{ result: DraftResult; topics: string[] }> {
    const p = (await this.d.party.state(userId, displayName)).state.party;
    if (!p) return { result: "not_in_party", topics: [] };
    if (!p.members.find((m) => m.you)?.leader) return { result: "not_leader", topics: [] };
    if (p.run) return { result: "run_active", topics: [] };
    if (!p.region) return { result: "no_region", topics: [] };
    if (!everyoneReady(p)) return { result: "not_ready", topics: [] };
    if (await this.busy(p.id)) return { result: "draft_active", topics: [] };
    const lineup = await this.d.lineup(userId);
    const quests = this.d.questsOf(p.region);
    if (!lineup || !quests.length) return { result: "unknown_region", topics: [] };
    const row = newDraft({ partyId: p.id, mode, region: p.region, quests, players: lineup.members.map((m) => m.userId) }, this.now(), this.rng);
    await this.d.drafts.create(row);
    if (row.stage === "done") await this.apply(row, lineup);
    return { result: "ok", topics: [partyTopic(p.id)] };
  }

  /** Point at a quest (or move your hand). Closes the round at once when everyone has chosen. */
  async pick(userId: string, quest: string): Promise<{ result: DraftResult; topics: string[] }> {
    const lineup = await this.d.lineup(userId);
    const draft = lineup ? await this.d.drafts.get(lineup.partyId) : null;
    if (!lineup || !draft || draft.row.stage !== "pick") return { result: "no_draft", topics: [] };
    const { row } = draft;
    if (!row.roundPlayers.includes(userId) || Object.values(row.assignments).includes(userId)) return { result: "not_choosing", topics: [] };
    if (!row.quests.includes(quest)) return { result: "unknown_quest", topics: [] };
    if (row.assignments[quest]) return { result: "taken", topics: [] };
    await this.d.drafts.pick(row.partyId, row.round, userId, quest);
    await this.tick(lineup);
    return { result: "ok", topics: [partyTopic(row.partyId)] };
  }

  /** Close the round if it's due (time up or everyone chose). Exactly one caller wins. True if anything changed. */
  async tick(lineup: Lineup): Promise<boolean> {
    const draft = await this.d.drafts.get(lineup.partyId);
    if (!draft) return false;
    const { row, picks } = draft;
    const members = lineup.members.map((m) => m.userId);
    const now = this.now();
    // A resolver that died mid-way: let someone else finish after a few seconds.
    const stuck = row.stage === "resolving" && now.getTime() - Date.parse(row.closesAt) > 10_000;
    if (!stuck && !roundDue(row, picks, members, now)) return false;
    if (!(await this.d.drafts.advance(row.partyId, { stage: row.stage, round: row.round }, { ...row, stage: "resolving" }))) return false;
    const next = resolveRound({ ...row, stage: "pick" }, picks, members, now, this.rng);
    await this.d.drafts.advance(row.partyId, { stage: "resolving", round: row.round }, next);
    if (next.stage === "done") await this.apply(next, lineup);
    return true;
  }

  /** The draft is settled: START the questline (C3) and claim each player's quest for them. */
  private async apply(row: DraftRow, lineup: Lineup) {
    const name = (userId: string) => lineup.members.find((m) => m.userId === userId)?.name ?? "Player";
    await this.d.endBoss?.(row.partyId);
    const started = await this.d.party.act(lineup.leader, name(lineup.leader), { action: "start" }, []);
    if (started.result !== "ok") {
      const why = PARTY_MESSAGES[started.result] ?? "the party changed.";
      await this.d.drafts.advance(row.partyId, { stage: row.stage, round: row.round }, { ...row, stage: "cancelled", note: `The quest pick was cancelled: ${why}` });
      return;
    }
    for (const [quest, userId] of Object.entries(row.assignments)) {
      if (!lineup.members.some((m) => m.userId === userId)) continue;
      await this.d.party.act(userId, name(userId), { action: "claim", quest }, [questKey(row.region, quest)]);
    }
  }

  /** What this player's browser sees. Finished drafts stay visible for the deal, then go away. */
  async view(lineup: Lineup, userId: string): Promise<DraftView | null> {
    const draft = await this.d.drafts.get(lineup.partyId);
    if (!draft) return null;
    const { row, picks } = draft;
    const now = this.now();
    const end = Date.parse(row.dealAt ?? row.closesAt) + DEAL_MS + DRAFT_SHOW_MS;
    if (!active(row) && now.getTime() > end) return null;
    const idOf = (u: string) => lineup.members.find((m) => m.userId === u)?.memberId ?? "";
    const owner = (u: string) => Object.entries(row.assignments).find(([, who]) => who === u)?.[0] ?? null;
    return {
      mode: row.mode, stage: row.stage, round: row.round, region: row.region, quests: row.quests,
      startedAt: row.startedAt, opensAt: row.opensAt, closesAt: row.closesAt, dealAt: row.dealAt, now: now.toISOString(), note: row.note,
      players: row.players.filter((u) => lineup.members.some((m) => m.userId === u)).map((u, i) => ({
        id: idOf(u), name: lineup.members.find((m) => m.userId === u)?.name ?? "Player", color: FIGHTER_COLORS[i % FIGHTER_COLORS.length], you: u === userId,
        choosing: row.stage === "pick" && row.roundPlayers.includes(u) && !owner(u), pick: row.stage === "pick" ? picks[u] ?? null : null, quest: owner(u)
      })),
      clashes: row.clashes.map((c) => ({ ...c, players: c.players.map(idOf), winner: idOf(c.winner), throws: c.throws.map((t) => t.map((r) => ({ p: idOf(r.p), t: r.t }))) }))
    };
  }

  async cancel(partyId: string) { await this.d.drafts.remove(partyId); }
}
