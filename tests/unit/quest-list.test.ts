import assert from "node:assert/strict";
import { test } from "node:test";
import { actionWord, difficultyOf, filterQuests, progressOf, statusWord, summarise, type QuestRow } from "../../lib/quest-list.ts";

const row = (over: Partial<QuestRow>): QuestRow => ({
  id: "q", title: "Quest 1: The Squirrel Chain", brief: "", regionSlug: "forest", regionTitle: "Forest of Patience", topic: "Dynamic Programming",
  concepts: ["climbing_stairs"], difficulty: 1, isBoss: false, xp: 15, gold: 5, shards: 0, tries: 0, state: "available", ...over
});

const rows = [
  row({ id: "a", state: "cleared", tries: 2 }),
  row({ id: "b", title: "Quest 2: The Owl's Ledger", difficulty: 2, tries: 3, xp: 30 }),
  row({ id: "c", title: "Quest 3: Rows of Roots", difficulty: 3, state: "locked" }),
  row({ id: "boss", title: "Boss: Old Bramblehorn", isBoss: true, difficulty: 3, state: "review", tries: 1, xp: 210 }),
  row({ id: "x", title: "Quest 1: Tide pools", regionSlug: "bay", regionTitle: "Salt Bay", topic: "Two Pointers", concepts: ["two_pointers"] })
];

test("status filter: not started, in progress, cleared (a rematch is still a clear)", () => {
  const base = { query: "", region: "all", difficulty: "all" as const };
  assert.deepEqual(filterQuests(rows, { ...base, status: "notStarted" }).map((r) => r.id), ["c", "x"]);
  assert.deepEqual(filterQuests(rows, { ...base, status: "inProgress" }).map((r) => r.id), ["b"]);
  assert.deepEqual(filterQuests(rows, { ...base, status: "cleared" }).map((r) => r.id), ["a", "boss"]);
  assert.equal(filterQuests(rows, { ...base, status: "all" }).length, 5);
});

test("search matches title, region, topic and concepts, word by word", () => {
  const f = (query: string) => filterQuests(rows, { query, status: "all", region: "all", difficulty: "all" }).map((r) => r.id);
  assert.deepEqual(f("bramble"), ["boss"]);
  assert.deepEqual(f("two pointers"), ["x"]);
  assert.deepEqual(f("salt tide"), ["x"]);
  assert.deepEqual(f("  ROOTS! "), ["c"]);
  assert.deepEqual(f("nothing like this"), []);
});

test("region and difficulty filters combine", () => {
  assert.deepEqual(filterQuests(rows, { query: "", status: "all", region: "forest", difficulty: 3 }).map((r) => r.id), ["c", "boss"]);
});

test("words for status and actions, and the summary", () => {
  assert.equal(statusWord(rows[1]), "In progress");
  assert.equal(statusWord(rows[3]), "Rematch due");
  assert.equal(statusWord(row({ isBoss: true, state: "cleared" })), "Defeated");
  assert.equal(actionWord(rows[0]), "Replay");
  assert.equal(actionWord(rows[1]), "Resume");
  assert.equal(actionWord(row({ isBoss: true })), "Fight");
  assert.equal(progressOf(rows[2]), "notStarted");
  assert.equal(difficultyOf(undefined, false), 1);
  assert.equal(difficultyOf(7, false), 3);
  assert.equal(difficultyOf(1, true), 3);
  assert.deepEqual(summarise(rows), { total: 5, cleared: 2, xpEarned: 225, bossesOpen: 0, rematches: 1 });
});
