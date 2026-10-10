import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { creditPlan, practiceFields, practiceHintCount, withPracticeReveal, type HelpChallenge } from "../../lib/progress-practice.ts";
import { applyClear, emptyProgress, mergeClientProgress, normalizeProgress, recordHint, recordSolution } from "../../lib/progress.ts";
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

// ── round 3: help opened in practice is free ──────────────────────────────────────────────────────────────────────

const ledger: HelpChallenge = { id: "vault-keepers-ledger", hints: [{ text: "h1" }, { text: "h2" }, { text: "h3" }], solution: { code: "SOLUTION" } };
const ledgerClear = { challengeId: ledger.id, baseXp: 30, gold: 10, shards: 0, hintMultiplier: 0.8, solutionMultiplier: 0.5 };

test("practice reveal → unlock → credited solve pays the FULL reward (the reveal is never stored)", () => {
  const before = emptyProgress();
  const stored = { hints: {}, solutions: {} };
  const hints = withPracticeReveal(stored, ledger, { kind: "hint", count: 3 });
  const sol = withPracticeReveal(stored, ledger, { kind: "solution" });
  assert.deepEqual(hints.hints[ledger.id], ["h1", "h2", "h3"], "the text is shown");
  assert.equal(sol.solutions[ledger.id], "SOLUTION");
  // Nothing about the reveal is in progress: the multipliers' only inputs are untouched.
  assert.deepEqual(before.hintsOpened, {});
  assert.deepEqual(before.solutionOpened, {});
  const { grant } = applyClear(before, ledgerClear);
  assert.deepEqual({ xp: grant?.xp, gold: grant?.gold }, { xp: 30, gold: 10 }, "full reward after unlocking");
});

test("help opened while unlocked keeps today's multipliers", () => {
  const withSolution = applyClear(recordSolution(emptyProgress(), ledger.id), ledgerClear).grant;
  assert.deepEqual({ xp: withSolution?.xp, gold: withSolution?.gold }, { xp: 15, gold: 5 }, "solution-assisted: × 0.5");
  const withHint = applyClear(recordHint(emptyProgress(), ledger.id, 3), ledgerClear).grant;
  assert.deepEqual({ xp: withHint?.xp, gold: withHint?.gold }, { xp: 24, gold: 8 }, "hint-assisted: × 0.8");
});

test("practiceHintCount: one more than recorded by default, the browser's count when given, clamped to the hints", () => {
  assert.equal(practiceHintCount(ledger, undefined, 0), 1);
  assert.equal(practiceHintCount(ledger, undefined, 1), 2);
  assert.equal(practiceHintCount(ledger, 2, 0), 2);
  assert.equal(practiceHintCount(ledger, 99, 0), 3);
  assert.equal(practiceHintCount(ledger, 0, 0), 1);
  assert.equal(practiceHintCount(ledger, 1.5, 0), 1, "non-integers fall back to the default");
  assert.equal(practiceHintCount({ id: "x", solution: { code: "" } }, 2, 0), 0, "no hints, nothing to reveal");
  // A practice reveal never hides hints already recorded while the question was unlocked.
  assert.deepEqual(withPracticeReveal({ hints: { [ledger.id]: ["h1", "h2"] }, solutions: {} }, ledger, { kind: "hint", count: 1 }).hints[ledger.id], ["h1", "h2"]);
});

test("stored progress is unchanged in shape: an old save (no practice data anywhere) still loads and pays in full", () => {
  const old = normalizeProgress({ version: 7, cleared: { "patience-pip-nests": true }, hintsOpened: {}, solutionOpened: {}, rewards: { xp: 15, gold: 5, shards: 0, grants: [] }, savedCode: {} });
  assert.equal(old.version, 7);
  assert.deepEqual(old.cleared, { "patience-pip-nests": true });
  assert.equal(old.rewards.xp, 15);
  assert.ok(!Object.keys(old).some((key) => /practice/i.test(key)), "no new stored field (and no migration)");
  assert.equal(applyClear(old, ledgerClear).grant?.xp, 30);
});

test("/api/progress decides practice at the moment of the reveal, before anything is recorded", () => {
  const route = readFileSync("app/api/progress/route.ts", "utf8");
  const decide = route.indexOf("practiceState(session.progressKey, found.pack, found.challenge, stored.cleared)");
  assert.ok(decide > 0, "server truth from the stored progress");
  for (const [action, record] of [["case \"open_hint\"", "recordHintOpened("], ["case \"open_solution\"", "recordSolutionOpened("]]) {
    const at = route.indexOf(action);
    const free = route.indexOf("if (free) return free;", at);
    const write = route.indexOf(record, at);
    assert.ok(at > 0 && free > at && write > free, `${action}: a practice reveal returns before ${record}`);
  }
  const run = readFileSync("app/api/run/route.ts", "utf8");
  assert.match(run, /practiceState\(session\.progressKey, pack, challenge, cleared\)/, "the run route uses the same decision");
});
