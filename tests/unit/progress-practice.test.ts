import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { creditPlan, helpAction, practiceFields } from "../../lib/progress-practice.ts";
import {
  applyClear, applyPartyReward, emptyProgress, hintsSeen, mergeClientProgress, normalizeProgress, recordHint, recordPracticeHint, recordPracticeSolution,
  recordSolution, serverOwned, solutionSeen
} from "../../lib/progress.ts";
import { mergeServerSnapshot, type VersionedServerProgress } from "../../lib/client-progress.ts";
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
  const writes = ["recordRunActivity(", "settleRunClear("];
  for (const call of writes) {
    const at = route.indexOf(call, route.indexOf("export async function POST"));
    assert.ok(at > 0, `${call} is still called`);
    assert.ok(at > (call === "recordRunActivity(" ? activityAt : clearAt), `${call} runs only inside its plan gate`);
  }
  // The clear's writes live in lib/run-clear.ts, which the route reaches only through settleRunClear.
  const settle = readFileSync("lib/run-clear.ts", "utf8");
  for (const call of ["deps.applyAuthoritativeClear(", "deps.creditPartyClear(", "deps.grantPartyReward(", "deps.party.recordClear(", "deps.party.rewarded("]) {
    assert.ok(settle.includes(call), `${call} is still called by settleRunClear`);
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

// ── rounds 3 + 4: practice help is free AND remembered (practiceRevealed) ────────────────────────────────────────

const LEDGER = "vault-keepers-ledger";
const ledgerClear = { challengeId: LEDGER, baseXp: 30, gold: 10, shards: 0, hintMultiplier: 0.8, solutionMultiplier: 0.5 };

test("practice reveal → unlock → credited solve pays the FULL reward; the reveal is stored, but only in practiceRevealed", () => {
  let p = emptyProgress();
  p = recordPracticeHint(p, LEDGER, 3);
  p = recordPracticeHint(p, LEDGER, 3);
  p = recordPracticeSolution(p, LEDGER);
  assert.deepEqual(p.practiceRevealed, { hints: { [LEDGER]: 2 }, solutions: { [LEDGER]: true } });
  assert.deepEqual(p.hintsOpened, {}, "never a hint-multiplier input");
  assert.deepEqual(p.solutionOpened, {}, "never a solution-multiplier input");
  const { grant, progress } = applyClear(p, { ...ledgerClear, review: { packSlug: "spun-vault-binary-search", topic: "x", schedule: [1, 3, 7] } });
  assert.deepEqual({ xp: grant?.xp, gold: grant?.gold }, { xp: 30, gold: 10 }, "full reward after unlocking");
  assert.equal(progress.reviews["spun-vault-binary-search"].rating, 1080, "review counts it as unassisted (+80)");
  assert.equal(applyPartyReward(p, ledgerClear).grant.xp, 30, "party reward ignores it too");
  assert.deepEqual(progress.practiceRevealed, p.practiceRevealed, "a clear keeps it");
});

test("help opened while unlocked keeps today's multipliers", () => {
  const withSolution = applyClear(recordSolution(emptyProgress(), LEDGER), ledgerClear).grant;
  assert.deepEqual({ xp: withSolution?.xp, gold: withSolution?.gold }, { xp: 15, gold: 5 }, "solution-assisted: × 0.5");
  const withHint = applyClear(recordHint(emptyProgress(), LEDGER, 3), ledgerClear).grant;
  assert.deepEqual({ xp: withHint?.xp, gold: withHint?.gold }, { xp: 24, gold: 8 }, "hint-assisted: × 0.8");
});

test("after the unlock: seen help stays free; the next recorded hint is max(recorded, practice) + 1; nothing new = no change", () => {
  let p = recordPracticeHint(recordPracticeHint(emptyProgress(), LEDGER, 3), LEDGER, 3);
  const v = p.version;
  p = recordHint(p, LEDGER, 3);
  assert.equal(p.hintsOpened[LEDGER], 3, "hint 3 is the first one recorded (not 1, which was seen free)");
  assert.equal(p.version, v + 1);
  assert.equal(recordHint(p, LEDGER, 3), p, "every hint shown: same object, no version bump");
  assert.equal(recordPracticeHint(p, LEDGER, 3), p, "practice hint with nothing new left: same object");
  const q = recordPracticeSolution(emptyProgress(), LEDGER);
  assert.equal(recordPracticeSolution(q, LEDGER), q, "repeat practice solution: same object");
  assert.equal(recordPracticeSolution(recordSolution(emptyProgress(), LEDGER), LEDGER).practiceRevealed, undefined, "an opened solution isn't re-stored as practice");
  assert.equal(hintsSeen(p, LEDGER), 3);
  assert.equal(solutionSeen(q, LEDGER), true);
});

test("helpAction: decided from stored counts only", () => {
  const empty = emptyProgress();
  const practised = recordPracticeSolution(recordPracticeHint(recordPracticeHint(empty, LEDGER, 2), LEDGER, 2), LEDGER);
  const table: Array<[string, Parameters<typeof helpAction>, string]> = [
    ["practice, new hint", ["hint", true, empty, LEDGER, 2], "practice_hint"],
    ["practice, new solution", ["solution", true, empty, LEDGER, 2], "practice_solution"],
    ["unlocked, new hint", ["hint", false, empty, LEDGER, 2], "record_hint"],
    ["unlocked, new solution", ["solution", false, empty, LEDGER, 2], "record_solution"],
    ["unlocked, all hints seen in practice", ["hint", false, practised, LEDGER, 2], "already_seen"],
    ["unlocked, solution seen in practice (free)", ["solution", false, practised, LEDGER, 2], "already_seen"],
    ["practice, solution already seen", ["solution", true, practised, LEDGER, 2], "already_seen"],
    ["no hints at all", ["hint", true, empty, LEDGER, 0], "already_seen"]
  ];
  for (const [name, args, want] of table) assert.equal(helpAction(...args), want, name);
});

test("normalizeProgress keeps practiceRevealed and filters it; old saves load without it; emptyProgress stays without it", () => {
  const old = normalizeProgress({ version: 7, cleared: { "patience-pip-nests": true }, hintsOpened: {}, solutionOpened: {}, rewards: { xp: 15, gold: 5, shards: 0, grants: [] }, savedCode: {} });
  assert.equal(old.version, 7);
  assert.ok(!("practiceRevealed" in old), "old save: key absent");
  assert.ok(!("practiceRevealed" in serverOwned(old)));
  assert.equal(applyClear(old, ledgerClear).grant?.xp, 30, "old save pays in full");
  assert.ok(!("practiceRevealed" in emptyProgress()), "session pruning compares saves with emptyProgress(): unchanged");
  const kept = normalizeProgress({ practiceRevealed: { hints: { [LEDGER]: 2, bad: "x", neg: -3 }, solutions: { [LEDGER]: true, no: false, junk: "yes" } } });
  assert.deepEqual(kept.practiceRevealed, { hints: { [LEDGER]: 2, neg: 0 }, solutions: { [LEDGER]: true } });
  assert.deepEqual(serverOwned(kept).practiceRevealed, kept.practiceRevealed, "serverOwned carries it");
  assert.deepEqual(mergeClientProgress(kept, { practiceRevealed: { hints: { other: 3 } } }).practiceRevealed, kept.practiceRevealed, "a browser save keeps it and can't write it");
});

test("mergeServerSnapshot carries practiceRevealed; a snapshot without it keeps the current one", () => {
  const base: VersionedServerProgress = { version: 1, cleared: {}, solutionOpened: {}, hintsOpened: {}, reviews: {}, rewards: {} };
  const withHelp = mergeServerSnapshot(base, { ...base, version: 2, practiceRevealed: { hints: { [LEDGER]: 1 }, solutions: {} } });
  assert.deepEqual(withHelp.practiceRevealed, { hints: { [LEDGER]: 1 }, solutions: {} });
  assert.deepEqual(mergeServerSnapshot(withHelp, { ...base, version: 3 }).practiceRevealed, withHelp.practiceRevealed);
  assert.equal(mergeServerSnapshot(withHelp, { ...base, version: 1, practiceRevealed: { hints: {}, solutions: {} } }), withHelp, "older snapshot ignored");
});

test("/api/progress decides practice at the moment of the reveal from stored progress; the party boss is never free", () => {
  const route = readFileSync("app/api/progress/route.ts", "utf8");
  assert.ok(route.includes("practiceState(session.progressKey, found.pack, found.challenge, stored.cleared)"), "server truth from the stored progress");
  assert.ok(route.includes("helpAction(kind, state.helpPractice, stored, id, hintTotal)"), "helpAction from stored counts");
  assert.ok(!/body\.count|count\?: unknown/.test(route), "no client hint count");
  const run = readFileSync("app/api/run/route.ts", "utf8");
  assert.match(run, /practiceState\(session\.progressKey, pack, challenge, cleared\)/, "the run route uses the same decision");
  const server = readFileSync("lib/progress-practice-server.ts", "utf8");
  assert.match(server, /helpPractice: practice && !partyBoss/, "help on the party's boss is recorded");
});
