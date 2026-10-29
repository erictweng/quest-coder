import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORY_ORDER, HASHBURY_QUESTS_REGION, PROBLEM_SET_REGION, actionWord, categoryId, categoryOf, categoryOptions, difficultyOf, filterQuests, hashburyQuestRows, progressOf, statusWord, summarise, type QuestRow } from "../../lib/quest-list.ts";
import { readdirSync, readFileSync } from "node:fs";

const row = (over: Partial<QuestRow>): QuestRow => ({
  id: "q", title: "Quest 1: The Squirrel Chain", brief: "", regionSlug: "forest", regionTitle: "Forest of Patience", topic: "Dynamic Programming",
  concepts: ["climbing_stairs"], difficulty: 1, isBoss: false, xp: 15, gold: 5, shards: 0, tries: 0, state: "available", category: "1-D DP", ...over
});

const rows = [
  row({ id: "a", state: "cleared", tries: 2 }),
  row({ id: "b", title: "Quest 2: The Owl's Ledger", difficulty: 2, tries: 3, xp: 30 }),
  row({ id: "c", title: "Quest 3: Rows of Roots", difficulty: 3, state: "locked" }),
  row({ id: "boss", title: "Boss: Old Bramblehorn", isBoss: true, difficulty: 3, state: "review", tries: 1, xp: 210 }),
  row({ id: "x", title: "Quest 1: Tide pools", regionSlug: "bay", regionTitle: "Salt Bay", topic: "Two Pointers", concepts: ["two_pointers"] })
];

test("status filter: not started, in progress, cleared (a rematch is still a clear)", () => {
  const base = { query: "", region: "all", difficulty: "all" as const, category: "all" };
  assert.deepEqual(filterQuests(rows, { ...base, status: "notStarted" }).map((r) => r.id), ["c", "x"]);
  assert.deepEqual(filterQuests(rows, { ...base, status: "inProgress" }).map((r) => r.id), ["b"]);
  assert.deepEqual(filterQuests(rows, { ...base, status: "cleared" }).map((r) => r.id), ["a", "boss"]);
  assert.equal(filterQuests(rows, { ...base, status: "all" }).length, 5);
});

test("search matches title, region, topic and concepts, word by word", () => {
  const f = (query: string) => filterQuests(rows, { query, status: "all", region: "all", difficulty: "all", category: "all" }).map((r) => r.id);
  assert.deepEqual(f("bramble"), ["boss"]);
  assert.deepEqual(f("two pointers"), ["x"]);
  assert.deepEqual(f("salt tide"), ["x"]);
  assert.deepEqual(f("  ROOTS! "), ["c"]);
  assert.deepEqual(f("nothing like this"), []);
});

test("region and difficulty filters combine", () => {
  assert.deepEqual(filterQuests(rows, { query: "", status: "all", region: "forest", difficulty: 3, category: "all" }).map((r) => r.id), ["c", "boss"]);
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

test("Hashbury rows: one region (Region 1), campaign order (errand n's quests, then its boss)", () => {
  const errands = [
    { n: 2, packSlug: "hashbury-fizzwick", steps: [{ challengeId: "f-q1" }, { challengeId: "boss-f" }] },
    { n: 1, packSlug: "hashbury-bramble", steps: [{ challengeId: "b-q1" }, { challengeId: "b-q2" }, { challengeId: "boss-b" }] }
  ];
  const out = hashburyQuestRows(errands, (id, packSlug) => row({ id, regionSlug: packSlug, regionTitle: packSlug, isBoss: id.startsWith("boss") }));
  assert.deepEqual(out.map((r) => [r.id, r.errand]), [["b-q1", 1], ["b-q2", 1], ["boss-b", 1], ["f-q1", 2], ["boss-f", 2]]);
  assert.ok(out.every((r) => r.regionSlug === "hashbury" && r.regionTitle === "Hashbury" && r.regionLabel === "Region 1" && r.topic === "Arrays & Hashing"));
  assert.deepEqual(filterQuests(out, { query: "hashbury", status: "all", region: HASHBURY_QUESTS_REGION.slug, difficulty: "all", category: "all" }).length, 5);
  assert.deepEqual(hashburyQuestRows([], () => row({})), []);
});

// ── Categories (Eric, 2026-10-29): Hashbury → Arrays & Hashing, Forest → 1-D DP, problems-graphs → Graphs; the Spun
// Vault → Binary Search and Tutorial Island → Basics are the build's calls. Derived from pack data, never from ids. ──

const serverPacks = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")));

test("every pack in content/ maps to one of the five categories", () => {
  const bySlug: Record<string, string> = Object.fromEntries(serverPacks.map((p) => [p.slug, categoryOf(p)]));
  for (const [slug, category] of Object.entries(bySlug)) {
    if (slug.startsWith("hashbury-")) assert.equal(category, "Arrays & Hashing", slug);
    else if (slug.startsWith("tutorial-island-")) assert.equal(category, "Basics", slug);
  }
  assert.equal(bySlug["forest-of-patience-climbing-stairs"], "1-D DP");
  assert.equal(bySlug["spun-vault-binary-search"], "Binary Search");
  assert.equal(bySlug["problems-graphs"], "Graphs");
  assert.ok(Object.values(bySlug).every((c) => (CATEGORY_ORDER as readonly string[]).includes(c)), JSON.stringify(bySlug));
});

test("categoryOf: problem set marker, then island, then metadata (with the 1-DP alias)", () => {
  assert.equal(categoryOf({ problemSet: { category: "Graphs" }, metadata: { category: "Other" } }), "Graphs");
  assert.equal(categoryOf({ island: { kind: "questline" }, metadata: { category: "Stacks" } }), "Basics");
  assert.equal(categoryOf({ metadata: { category: "1-DP" } }), "1-D DP");
  assert.equal(categoryOf({ metadata: { topic: "Trees" } }), "Trees");
  assert.equal(categoryId("Arrays & Hashing"), "arrays-hashing");
  assert.equal(categoryId("1-D DP"), "1-d-dp");
});

test("Category filter: options in the approved order, and it combines with the other filters", () => {
  const mixed = [
    row({ id: "basics", category: "Basics", regionSlug: "tutorial-island-royal-joust" }),
    row({ id: "islands", category: "Graphs", regionSlug: PROBLEM_SET_REGION.slug, regionTitle: PROBLEM_SET_REGION.title, difficulty: 2 }),
    row({ id: "vault", category: "Binary Search", regionSlug: "spun-vault-binary-search" }),
    row({ id: "stairs", category: "1-D DP", isBoss: true, difficulty: 3 }),
    row({ id: "sum", category: "Arrays & Hashing", regionSlug: "hashbury" })
  ];
  assert.deepEqual(categoryOptions(mixed).map((c) => c.label), ["Arrays & Hashing", "1-D DP", "Graphs", "Binary Search", "Basics"]);
  assert.deepEqual(categoryOptions([row({ category: "Trees" }), row({ category: "Graphs" })]).map((c) => c.id), ["graphs", "trees"]);
  const f = (category: string, more = {}) => filterQuests(mixed, { query: "", status: "all", region: "all", difficulty: "all", category, ...more }).map((r) => r.id);
  assert.deepEqual(f("graphs"), ["islands"]);
  assert.deepEqual(f("1-d-dp"), ["stairs"]);
  assert.deepEqual(f("all").length, 5);
  assert.deepEqual(f("graphs", { difficulty: 3 }), []);
  assert.deepEqual(f("graphs", { region: PROBLEM_SET_REGION.slug }), ["islands"]);
  assert.deepEqual(f("nothing-like-this"), []);
  // Search finds the category name too.
  assert.deepEqual(filterQuests(mixed, { query: "binary search", status: "all", region: "all", difficulty: "all", category: "all" }).map((r) => r.id), ["vault"]);
});
