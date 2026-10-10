/**
 * Server side of practice mode: is this question in practice for this player RIGHT NOW? One answer for every route
 * (`/api/run` before grading, `/api/progress` at the moment of a hint/solution reveal), so they can never disagree.
 * The pure rules are in lib/progress-practice.ts (`creditPlan`) and lib/hashbury-errands.ts (`missingRequirements`).
 */
import { getPartyStore, type PartyClaimInfo } from "./party-store";
import { missingPrerequisites, type QuestChallenge, type QuestPack } from "./quests";
import { creditPlan } from "./progress-practice";

export type PracticeState = {
  /** Unmet requirement ids from the server's own `cleared` (empty = unlocked). */
  missing: string[];
  /** Party questline (C3): a quest claimed in the party's region is played in the leader's world, so it isn't practice. */
  partyClaim: PartyClaimInfo | null;
  practice: boolean;
};

export async function practiceState(progressKey: string, pack: QuestPack, challenge: QuestChallenge, cleared: Record<string, boolean>): Promise<PracticeState> {
  const missing = missingPrerequisites(pack, challenge, cleared);
  let partyClaim: PartyClaimInfo | null = null;
  if (challenge.id !== pack.boss.id) {
    const store = await getPartyStore();
    const claim = await store.claimFor(progressKey, challenge.id).catch(() => null);
    partyClaim = claim && claim.region === pack.slug ? claim : null;
  }
  const { practice } = creditPlan({ mode: "run", passed: false, missing, partyClaim: Boolean(partyClaim) });
  return { missing, partyClaim, practice };
}
