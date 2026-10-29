/**
 * Server side of practice mode: is this question in practice for this player RIGHT NOW? One answer for every route
 * (`/api/run` before grading, `/api/progress` at the moment of a hint/solution reveal), so they can never disagree.
 * The pure rules are in lib/progress-practice.ts (`creditPlan`, `helpAction`) and lib/hashbury-errands.ts
 * (`missingRequirements`).
 */
import { getBossStore } from "./party-boss-store";
import { getPartyStore, type PartyClaimInfo } from "./party-store";
import { missingPrerequisites, type AnyQuestPack, type QuestChallenge } from "./quests";
import { creditPlan } from "./progress-practice";

export type PracticeState = {
  /** Unmet requirement ids from the server's own `cleared` (empty = unlocked). */
  missing: string[];
  /** Party questline (C3): a quest claimed in the party's region is played in the leader's world, so it isn't practice. */
  partyClaim: PartyClaimInfo | null;
  /**
   * The boss of the region this player's party is running (questline or boss fight). Bosses are never claimed, but
   * the party boss is fought together and paid by quest_coder_grant_party_reward / applyPartyReward, which apply the
   * hint/solution multipliers from `hintsOpened` / `solutionOpened`. So help on it must be recorded, never free.
   */
  partyBoss: boolean;
  /** Run/Submit: graded but credited nothing (creditPlan). Not changed by `partyBoss`: the party boss is graded by /api/party/boss. */
  practice: boolean;
  /** Hints / Show solution are free and stored in `practiceRevealed`: practice, and not the party's boss. */
  helpPractice: boolean;
};

export async function practiceState(progressKey: string, pack: AnyQuestPack, challenge: QuestChallenge, cleared: Record<string, boolean>): Promise<PracticeState> {
  const missing = missingPrerequisites(pack, challenge, cleared);
  let partyClaim: PartyClaimInfo | null = null;
  let partyBoss = false;
  if (challenge.id !== pack.boss?.id) {
    const store = await getPartyStore();
    const claim = await store.claimFor(progressKey, challenge.id).catch(() => null);
    partyClaim = claim && claim.region === pack.slug ? claim : null;
  } else if (missing.length) {
    // Only needed when the boss is locked in this player's own campaign (otherwise it isn't practice anyway).
    const ctx = await (await getBossStore()).context(progressKey).catch(() => null);
    partyBoss = Boolean(ctx && (ctx.runRegion === pack.slug || ctx.boss?.region === pack.slug));
  }
  const { practice } = creditPlan({ mode: "run", passed: false, missing, partyClaim: Boolean(partyClaim) });
  return { missing, partyClaim, partyBoss, practice, helpPractice: practice && !partyBoss };
}
