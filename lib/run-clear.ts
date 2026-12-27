/**
 * What a credited Submit on /api/run writes (server only): the clear, the reward and the party clear.
 * Rewards are paid once per player and quest, ever (solo first clear or party reward); clears can repeat.
 * The writes are injected so the rule can be tested against the local stores; the route passes the real ones.
 */
import type { ClearInput, RewardGrant } from "./progress";
import type { PartyClaimInfo, PartyStore } from "./party-store";

export type RunClearDeps = {
  party: Pick<PartyStore, "rewarded" | "recordClear">;
  applyAuthoritativeClear(userId: string, clear: ClearInput): Promise<{ grant: RewardGrant | null }>;
  grantPartyReward(userId: string, clear: ClearInput): Promise<RewardGrant | null>;
  creditPartyClear(userId: string, challengeId: string): Promise<unknown>;
  pingTopics(topics: string[]): Promise<unknown>;
};

export type RunClearOutcome = { reward: RewardGrant | null; party: { cleared: true; leaderWorld: boolean } | null };

export async function settleRunClear(
  deps: RunClearDeps,
  input: { progressKey: string; clear: ClearInput; cleared: Record<string, boolean>; partyClaim: PartyClaimInfo | null }
): Promise<RunClearOutcome> {
  const { progressKey, clear, cleared, partyClaim } = input;
  const questId = clear.challengeId;
  let reward: RewardGrant | null = null;
  let party: RunClearOutcome["party"] = null;
  // Fail closed: if the lookup errors we can't know whether a party already paid, so it throws before anything is
  // written (the route answers 500 and the player resubmits). Reading it as "not rewarded" would pay twice.
  const rewardedInParty = await deps.party.rewarded(progressKey, questId);
  const partyClear = partyClaim ? await deps.party.recordClear(progressKey, questId) : null;
  if (partyClear && partyClear.leader !== progressKey) {
    // A member in the leader's world: the clear moves the leader's campaign; the solver gets the rewards
    // unless they already had them, and their own campaign stays where it is.
    await deps.creditPartyClear(partyClear.leader, questId);
    reward = partyClear.firstReward && !cleared[questId] ? await deps.grantPartyReward(progressKey, clear) : null;
    party = { cleared: true, leaderWorld: true };
  } else if (rewardedInParty && !cleared[questId]) {
    // Already rewarded in a party: this clear counts in your campaign, without paying again.
    await deps.creditPartyClear(progressKey, questId);
    if (partyClear) party = { cleared: true, leaderWorld: false };
  } else {
    reward = (await deps.applyAuthoritativeClear(progressKey, clear)).grant;
    if (partyClear) party = { cleared: true, leaderWorld: false };
  }
  if (partyClear) await deps.pingTopics(partyClear.topics);
  return { reward, party };
}
