import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { creditPlan, practiceFields } from "../../lib/progress-practice.ts";
import { emptyProgress, mergeClientProgress, recordHint, recordSolution } from "../../lib/progress.ts";
import { isPractice, missingRequirements, type HashburyPackLike } from "../../lib/hashbury-errands.ts";

/**
 * Practice mode (addendum 1 §2): a question the campaign still has locked is graded but earns nothing.
 * lib/progress-practice.ts decides which writes a graded Run/Submit may make; these tests pin that decision and the
 * places that must ask it.
 */

const forest: HashburyPackLike = { slug: "forest-of-patience-climbing-stairs", title: "Forest", status: "validated", quests: [{ id: "patience-pip-nests" }], boss: { id: "boss-old-bramblehorn", unlock: { requiresQuestIds: ["patience-pip-nests"] } } };
const vault: HashburyPackLike = { slug: "spun-vault-binary-search", title: "Vault", status: "validated", quests: [{ id: "vault-keepers-ledger", unlock: { requiresQuestIds: ["boss-old-bramblehorn"] } }], boss: { id: "boss-mimic-king", unlock: { requiresQuestIds: ["vault-keepers-ledger"] } } };

test("creditPlan: a locked question is graded as practice; it never records activity, a clear or rewards", () => {
  const table: Array<[string, Parameters<typeof creditPlan>[0], { practice: boolean; activity: boolean; clear: boolean }]> = [
    ["unlocked passing Submit", { mode: "submit", passed: true, missing: [], partyClaim: false }, { practice: false, activity: true, clear: true }],
    ["unlocked failing Submit", { mode: "submit", passed: false, missing: [], partyClaim: false }, { practice: false, activity: true, clear: false }],
    ["unlocked Run", { mode: "run", passed: true, missing: [], partyClaim: false }, { practice: false, activity: false, clear: false }],
    ["locked passing Submit", { mode: "submit", passed: true, missing: ["boss-old-bramblehorn"], partyClaim: false }, { practice: true, activity: false, clear: false }],
    ["locked failing Submit", { mode: "submit", passed: false, missing: ["a"], partyClaim: false }, { practice: true, activity: false, clear: false }],
    ["locked Run", { mode: "run", passed: true, missing: ["a"], partyClaim: false }, { practice: true, activity: false, clear: false }],
    ["party claim in the leader's world (C3, unchanged)", { mode: "submit", passed: true, missing: ["a"], partyClaim: true }, { practice: false, activity: true, clear: true }]
  ];
  for (const [name, input, want] of table) {
    const plan = creditPlan(input);
    assert.deepEqual({ practice: plan.practice, activity: plan.activity, clear: plan.clear }, want, name);
    assert.deepEqual(plan.missing, want.practice ? [...input.missing] : [], `${name}: missing`);
  }
});

test("practiceFields: the response shape the UI consumes", () => {
  assert.deepEqual(practiceFields(creditPlan({ mode: "submit", passed: true, missing: ["x", "y"], partyClaim: false })), { practice: true, missing: ["x", "y"] });
  assert.deepEqual(practiceFields(creditPlan({ mode: "submit", passed: true, missing: [], partyClaim: false })), { practice: false });
});

test("isPractice = missingRequirements is non-empty; a cleared question is never practice (replays keep paying nothing, as before)", () => {
  const packs = [forest, vault];
  assert.equal(isPractice(vault, vault.quests[0], packs, {}), true);
  assert.deepEqual(missingRequirements(vault, vault.quests[0], packs, {}), ["boss-old-bramblehorn"]);
  assert.equal(isPractice(vault, vault.quests[0], packs, { "boss-old-bramblehorn": true }), false);
  assert.equal(isPractice(vault, vault.quests[0], packs, { "vault-keepers-ledger": true }), false, "already cleared before the switch: keeps it");
  assert.equal(isPractice(forest, forest.quests[0], packs, {}), false);
});

test("the run route asks the plan before every progress write and no longer refuses locked questions", () => {
  const route = readFileSync("app/api/run/route.ts", "utf8");
  assert.ok(!route.includes("prerequisite_locked"), "locked Run/Submit is graded (practice), not refused");
  assert.match(route, /creditPlan\(\{ mode, passed, missing, partyClaim: Boolean\(partyClaim\) \}\)/, "the plan uses the server's own missing list");
  const activityAt = route.indexOf("if (plan.activity)");
  const clearAt = route.indexOf("if (plan.clear)");
  assert.ok(activityAt > 0 && clearAt > activityAt, "both writes are gated");
  const writes = ["recordRunActivity(", "applyAuthoritativeClear(", "creditPartyClear(", "grantPartyReward(", "store.recordClear(", "store.rewarded("];
  for (const call of writes) {
    const at = route.indexOf(call, route.indexOf("export async function POST"));
    assert.ok(at > 0, `${call} is still called`);
    assert.ok(at > (call === "recordRunActivity(" ? activityAt : clearAt), `${call} runs only inside its plan gate`);
  }
  assert.match(route, /\.\.\.practiceFields\(plan\)/, "the graded response carries practice/missing");
  assert.match(route, /\.\.\.practiceFields\(practice\(payload\.mode, false\)\)/, "a source-blocked response carries them too");
});

test("/api/progress: help is open for locked questions and only reveals text; saves can't write server-owned state", () => {
  const route = readFileSync("app/api/progress/route.ts", "utf8");
  assert.ok(!route.includes("prerequisite_locked"), "hints and the solution are allowed in practice");
  // Hints/solution touch only their reveal records.
  const before = emptyProgress();
  for (const after of [recordHint(before, "vault-keepers-ledger", 2), recordSolution(before, "vault-keepers-ledger")]) {
    assert.deepEqual(after.cleared, {});
    assert.deepEqual(after.rewards, before.rewards);
    assert.deepEqual(after.reviews, {});
    assert.deepEqual(after.activeDays, {});
  }
  // A browser save (PUT) that claims a practice clear, rewards, a review or a streak day changes none of them.
  const merged = mergeClientProgress(before, {
    practice: false,
    cleared: { "vault-keepers-ledger": true },
    rewards: { xp: 999, gold: 99, shards: 9, skills: { x: 5 }, grants: [] },
    reviews: { "spun-vault-binary-search": { bossId: "boss-mimic-king" } },
    activeDays: { "2026-10-09": 3 },
    attempts: { "vault-keepers-ledger": [{ id: "a1", passed: true, mode: "submit" }] }
  });
  assert.deepEqual(merged.cleared, {});
  assert.deepEqual(merged.rewards, before.rewards);
  assert.deepEqual(merged.reviews, {});
  assert.deepEqual(merged.activeDays, {});
  assert.equal(merged.attempts["vault-keepers-ledger"].length, 1, "the attempt log is the player's own (client-owned, credits nothing)");
});
