import assert from "node:assert/strict";
import { test } from "node:test";

test("party clears: the solver's rewards don't clear; the leader's clear has no rewards", async () => {
  const { applyPartyReward, creditClear, emptyProgress } = await import("../../lib/progress.ts");
  const solver = applyPartyReward(emptyProgress(), { challengeId: "q1", baseXp: 40, shards: 0, gold: 10, skill: "binary-search" });
  assert.equal(solver.progress.cleared.q1, undefined);
  assert.equal(solver.progress.rewards.xp, 40);
  assert.equal(solver.progress.rewards.gold, 10);
  assert.equal(solver.progress.rewards.skills["binary-search"], 40);
  assert.equal(solver.grant.reason, "party reward grant");
  const leader = creditClear(emptyProgress(), "q1");
  assert.equal(leader.cleared.q1, true);
  assert.equal(leader.rewards.xp, 0);
  assert.equal(creditClear(leader, "q1"), leader, "no change twice");
});
