import assert from "node:assert/strict";
import { test } from "node:test";
import { canPractice, helpCost, HELP_FREE_LINE, practiceSeenHintLine, practiceClearDetail, practiceClearText, practiceNotice, practiceOf, practiceRowReason, requirementName, requirementPhrase } from "../../components/solve/practice.ts";

const titles: Record<string, string> = { "q-a": "Quest 1: Is It on the Wall?", "q-b": "Quest 2: Pin It Up", "boss-x": "Boss: The Forged Tickets", "q-c": "Third" };
const titleOf = (id: string) => titles[id] ?? null;

test("requirement names: bare titles; unregistered errands by boss number; unknown ids fall back to the id", () => {
  assert.equal(requirementName("q-a", titleOf), "Is It on the Wall?");
  assert.equal(requirementName("boss-x", titleOf), "The Forged Tickets");
  assert.equal(requirementName("hashbury-errand-3-boss-not-registered", titleOf), "Hashbury Boss 3 (Exact Change)");
  assert.equal(requirementName("mystery", titleOf), "mystery");
});

test("requirement phrase: one, two, many; duplicates collapse; empty has a fallback", () => {
  assert.equal(requirementPhrase(["boss-x"], titleOf), "The Forged Tickets");
  assert.equal(requirementPhrase(["q-a", "q-b"], titleOf), "Is It on the Wall? and Pin It Up");
  assert.equal(requirementPhrase(["q-a", "q-b", "boss-x", "q-c"], titleOf), "Is It on the Wall?, Pin It Up and 2 more");
  assert.equal(requirementPhrase(["q-a", "q-a"], titleOf), "Is It on the Wall?");
  assert.equal(requirementPhrase([], titleOf), "the earlier quests");
});

test("notice, row reason and practice clear say it in words (is/are)", () => {
  assert.equal(practiceNotice(["boss-x"], titleOf), "Practice: no rewards or campaign progress until The Forged Tickets is cleared on the map.");
  assert.equal(practiceNotice(["q-a", "q-b"], titleOf), "Practice: no rewards or campaign progress until Is It on the Wall? and Pin It Up are cleared on the map.");
  assert.equal(practiceRowReason(["boss-x"], titleOf), "Locked on the map until The Forged Tickets is cleared · practice only, no rewards");
  assert.equal(practiceClearText(["boss-x"], titleOf), "Practice clear: every test passed, but nothing is earned yet. Come back when it's unlocked to earn it (clear The Forged Tickets on the map first).");
  assert.equal(practiceClearDetail(["boss-x"], titleOf), "But nothing is earned yet. Come back when it's unlocked to earn it (clear The Forged Tickets on the map first).");
});

test("practice comes only from the server's response fields", () => {
  assert.deepEqual(practiceOf(null), { practice: false, missing: [] });
  assert.deepEqual(practiceOf({}), { practice: false, missing: [] });
  assert.deepEqual(practiceOf({ practice: true, missing: ["q-a"] }), { practice: true, missing: ["q-a"] });
  assert.deepEqual(practiceOf({ practice: true, missing: ["q-a", 7 as unknown as string] }), { practice: true, missing: ["q-a"] });
});

test("Quests page: every locked row can be practised except a party lock; open rows aren't practice", () => {
  assert.equal(canPractice({ state: "locked" }, false), true);
  assert.equal(canPractice({ state: "locked" }, true), false);
  for (const state of ["available", "cleared", "review"]) assert.equal(canPractice({ state }, false), false);
});

test("help cost: free only on the server's practice answer; a local lock alone is 'unconfirmed'; else normal", () => {
  assert.equal(helpCost(true, true), "free");
  assert.equal(helpCost(true, false), "free");
  assert.equal(helpCost(false, true), "normal");
  assert.equal(helpCost(undefined, true), "unconfirmed");
  assert.equal(helpCost(undefined, false), "normal");
  assert.match(HELP_FREE_LINE, /^Free in practice: nothing is recorded/);
});

test("after the unlock: hints seen free in practice stay free; the next one is max(recorded, practice) + 1", () => {
  assert.equal(practiceSeenHintLine(0, 0, 3), null);
  assert.equal(practiceSeenHintLine(2, 1, 3), null);
  assert.equal(practiceSeenHintLine(0, 1, 3), "Hint 1 was seen free in practice and stays free. The next one (hint 2) counts.");
  assert.equal(practiceSeenHintLine(0, 1, 1), "Hint 1 was seen free in practice and stays free.");
  assert.equal(practiceSeenHintLine(0, 2, 3), "Hints 1\u20132 were seen free in practice and stay free. The next one (hint 3) counts.");
  assert.equal(practiceSeenHintLine(1, 3, 3), "Hints 2\u20133 were seen free in practice and stay free.");
});
