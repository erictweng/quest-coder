import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  errandsFromPacks, hashburyKeys, hashburyStartTarget, hashburyStates, missingErrandBossId, missingRequirements, registryProblems, requiredQuestIds,
  type HashburyErrand, type HashburyPackLike
} from "../../lib/hashbury-errands.ts";

/** Hashbury errands: map states, start target, plates/Town Key and the server's unlock rule (lib/hashbury-errands.ts). */

const fixture = JSON.parse(readFileSync("tests/fixtures/hashbury/hashbury-fixture.json", "utf8")) as HashburyPackLike;

/** A synthetic errand pack: `quests` teaching quests chained in order, then the boss needing all of them. */
function errandPack(n: number, opts: { quests?: number; status?: string; key?: string; difficulty?: "Easy" | "Medium" } = {}): HashburyPackLike {
  const key = opts.key ?? `e${n}`, count = opts.quests ?? 3;
  const easy = (opts.difficulty ?? (n <= 3 ? "Easy" : "Medium")) === "Easy";
  const table = count === 2 ? (easy ? [[20, 7], [25, 8]] : [[40, 13], [50, 17]]) : easy ? [[12, 4], [15, 5], [18, 6]] : [[25, 8], [30, 10], [35, 12]];
  const ids = Array.from({ length: count }, (_, i) => `hashbury-${key}-q${i + 1}`);
  return {
    slug: `hashbury-${key}`, title: `Errand ${n}`, status: opts.status ?? "validated", hashbury: { n },
    quests: ids.map((id, i) => ({ id, title: `Q${i + 1}`, unlock: { requiresQuestIds: i ? [ids[i - 1]] : [] }, rewards: { xp: (table[i] ?? [1, 1])[0], gold: (table[i] ?? [1, 1])[1] } })),
    boss: { id: `boss-${key}`, title: `Boss ${n}`, unlock: { requiresQuestIds: ids }, rewards: easy ? { xp: 105, gold: 35, shards: 1 } : { xp: 210, gold: 70, shards: 1 } }
  };
}
const forest: HashburyPackLike = { slug: "forest-of-patience-climbing-stairs", title: "Forest", status: "validated", quests: [{ id: "patience-pip-nests" }], boss: { id: "boss-old-bramblehorn", unlock: { requiresQuestIds: ["patience-pip-nests"] } } };
const vault: HashburyPackLike = { slug: "spun-vault-binary-search", title: "Vault", status: "validated", quests: [{ id: "vault-keepers-ledger", unlock: { requiresQuestIds: ["boss-old-bramblehorn"] } }, { id: "vault-find-the-seam", unlock: { requiresQuestIds: ["vault-keepers-ledger"] } }], boss: { id: "boss-mimic-king", unlock: { requiresQuestIds: ["vault-keepers-ledger", "vault-find-the-seam"] } } };
const ids = (e: HashburyErrand) => e.steps.map((s) => s.challengeId);
const all = (...lists: string[][]) => Object.fromEntries(lists.flat().map((id) => [id, true]));

test("errands: none registered, a preview fixture hidden by default, preview included on request", () => {
  assert.deepEqual(errandsFromPacks([]), []);
  assert.deepEqual(errandsFromPacks([forest, vault]), [], "regions aren't errands");
  assert.deepEqual(errandsFromPacks([forest, fixture]), [], "preview is hidden from players");
  const [e] = errandsFromPacks([forest, fixture], { includePreview: true });
  assert.deepEqual({ n: e.n, packSlug: e.packSlug, status: e.status, lc: e.lc, difficulty: e.difficulty }, { n: 1, packSlug: "hashbury-fixture", status: "preview", lc: "LC 217 · Contains Duplicate", difficulty: "Easy" });
  assert.deepEqual(e.steps, [
    { challengeId: "hashbury-fixture-a", title: "Fixture A: Say One", isBoss: false, xp: 20, gold: 7, shards: 0 },
    { challengeId: "hashbury-fixture-b", title: "Fixture B: On the Wall?", isBoss: false, xp: 25, gold: 8, shards: 0 },
    { challengeId: "boss-hashbury-fixture", title: "Fixture Boss: Any Repeat?", isBoss: true, xp: 105, gold: 35, shards: 1 }
  ]);
  assert.deepEqual(errandsFromPacks([errandPack(3), errandPack(1), errandPack(2)]).map((x) => x.n), [1, 2, 3], "sorted by n");
});

test("hashburyStates: soon without a pack, open/locked by the previous boss, cleared by its own, done = cleared steps", () => {
  const [e1, e2, e3, , e5] = errandsFromPacks([1, 2, 3, 4, 5].map((n) => errandPack(n)));
  const errands = [e1, e2, e3, e5]; // errand 4 has no released pack yet
  const table: [string, Record<string, boolean>, ReturnType<typeof hashburyStates>][] = [
    ["nothing cleared", {}, { 1: { state: "open", done: 0 }, 2: { state: "locked", done: 0 }, 3: { state: "locked", done: 0 }, 5: { state: "locked", done: 0 } }],
    ["two quests of 1", all(ids(e1).slice(0, 2)), { 1: { state: "open", done: 2 }, 2: { state: "locked", done: 0 }, 3: { state: "locked", done: 0 }, 5: { state: "locked", done: 0 } }],
    ["boss 1", all(ids(e1)), { 1: { state: "cleared", done: 4 }, 2: { state: "open", done: 0 }, 3: { state: "locked", done: 0 }, 5: { state: "locked", done: 0 } }],
    ["bosses 1-3: 4 is soon, so 5 stays locked", all(ids(e1), ids(e2), ids(e3)), { 1: { state: "cleared", done: 4 }, 2: { state: "cleared", done: 4 }, 3: { state: "cleared", done: 4 }, 5: { state: "locked", done: 0 } }]
  ];
  for (const [name, cleared, want] of table) assert.deepEqual(hashburyStates(errands, cleared), want, name);
  assert.deepEqual(hashburyStates([], {}), {}, "no packs: every boss stays soon (missing)");
});

test("hashburyStartTarget: the first uncleared step of an open errand; null while soon or locked; replay from the start", () => {
  const errands = errandsFromPacks([errandPack(1), errandPack(2)]);
  const [e1, e2] = errands;
  const table: [number, Record<string, boolean>, { packSlug: string; challengeId: string } | null][] = [
    [1, {}, { packSlug: "hashbury-e1", challengeId: "hashbury-e1-q1" }],
    [1, all(ids(e1).slice(0, 3)), { packSlug: "hashbury-e1", challengeId: "boss-e1" }],
    [2, {}, null],
    [2, all(ids(e1)), { packSlug: "hashbury-e2", challengeId: "hashbury-e2-q1" }],
    [1, all(ids(e1)), { packSlug: "hashbury-e1", challengeId: "hashbury-e1-q1" }],
    [2, all(ids(e1), ids(e2).slice(1)), { packSlug: "hashbury-e2", challengeId: "hashbury-e2-q1" }],
    [3, all(ids(e1), ids(e2)), null]
  ];
  for (const [n, cleared, want] of table) assert.deepEqual(hashburyStartTarget(n, errands, cleared), want, `errand ${n} with ${Object.keys(cleared).length} clears`);
});

test("hashburyKeys: one plate per cleared errand boss; the Town Key with errand 8's boss", () => {
  const errands = errandsFromPacks([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => errandPack(n, { quests: [4, 6, 9].includes(n) ? 2 : 3 })));
  const bosses = (k: number) => all(errands.slice(0, k).map((e) => [e.steps[e.steps.length - 1].challengeId]).flat());
  assert.deepEqual(hashburyKeys(errands, {}), { plates: 0, townKey: false });
  assert.deepEqual(hashburyKeys(errands, all(ids(errands[0]).slice(0, 3))), { plates: 0, townKey: false }, "quests alone earn nothing");
  assert.deepEqual(hashburyKeys(errands, bosses(3)), { plates: 3, townKey: false });
  assert.deepEqual(hashburyKeys(errands, bosses(7)), { plates: 7, townKey: false });
  assert.deepEqual(hashburyKeys(errands, bosses(8)), { plates: 8, townKey: true }, "the Queen endorses the Town Key after errand 8");
  assert.deepEqual(hashburyKeys(errands, bosses(9)), { plates: 9, townKey: true });
  assert.deepEqual(hashburyKeys([], {}), { plates: 0, townKey: false });
});

test("unlocks: inside an errand content decides; errand n's first quest also needs errand n−1's boss", () => {
  const p1 = errandPack(1), p2 = errandPack(2), p3 = errandPack(3), packs = [forest, vault, p1, p2, p3];
  assert.deepEqual(requiredQuestIds(p1, p1.quests[0], packs), []);
  assert.deepEqual(requiredQuestIds(p1, p1.quests[1], packs), ["hashbury-e1-q1"]);
  assert.deepEqual(requiredQuestIds(p2, p2.quests[0], packs), ["boss-e1"]);
  assert.deepEqual(requiredQuestIds(p2, p2.quests[1], packs), ["hashbury-e2-q1"], "only the first quest carries the chain");
  // A locked errand's quest is refused (the run/progress APIs refuse while this is non-empty).
  assert.deepEqual(missingRequirements(p2, p2.quests[0], packs, all(ids(errandsFromPacks([p1])[0]).slice(0, 3))), ["boss-e1"]);
  assert.deepEqual(missingRequirements(p2, p2.quests[0], packs, { "boss-e1": true }), []);
  assert.deepEqual(missingRequirements(p2, p2.boss, packs, { "boss-e1": true }), ["hashbury-e2-q1", "hashbury-e2-q2", "hashbury-e2-q3"]);
  // Errand 3 registered without errand 2: its first quest stays locked, whatever is cleared.
  assert.deepEqual(requiredQuestIds(p3, p3.quests[0], [p1, p3]), [missingErrandBossId(2)]);
  assert.ok(missingRequirements(p3, p3.quests[0], [p1, p3], all(ids(errandsFromPacks([p1])[0]))).length > 0);
  // A quest already cleared stays playable (replays).
  assert.deepEqual(missingRequirements(p2, p2.quests[0], packs, { "hashbury-e2-q1": true }), []);
});

test("the Spun Vault switch on the server: Bramblehorn until the finale is released, then the finale's boss", () => {
  const finale = errandPack(9, { quests: 2 });
  const vaultFirst = vault.quests[0];
  assert.deepEqual(requiredQuestIds(vault, vaultFirst, [forest, vault]), ["boss-old-bramblehorn"], "today");
  assert.deepEqual(requiredQuestIds(vault, vaultFirst, [forest, vault, { ...finale, status: "preview" }]), ["boss-old-bramblehorn"], "a preview finale changes nothing");
  assert.deepEqual(requiredQuestIds(vault, vaultFirst, [forest, vault, finale]), ["boss-e9"], "released finale");
  assert.deepEqual(requiredQuestIds(vault, vault.quests[1], [forest, vault, finale]), ["vault-keepers-ledger"]);
  assert.deepEqual(requiredQuestIds(forest, forest.boss, [forest, vault, finale]), ["patience-pip-nests"], "the Forest is untouched");
  assert.deepEqual(missingRequirements(vault, vaultFirst, [forest, vault, finale], { "boss-old-bramblehorn": true }), ["boss-e9"]);
  assert.deepEqual(missingRequirements(vault, vaultFirst, [forest, vault, finale], { "boss-old-bramblehorn": true, "vault-keepers-ledger": true }), [], "already reached");
});

test("registry checks: content-style packs pass; stale or broken references fail instead of silently locking", () => {
  assert.deepEqual(registryProblems([forest, vault]), []);
  assert.deepEqual(registryProblems([forest, vault, fixture]), []);
  assert.deepEqual(registryProblems([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => errandPack(n, { quests: [4, 6, 9].includes(n) ? 2 : 3 }))), []);
  // Marta's pack still pointing at the dropped LC 451 quest.
  const marta = errandPack(5, { key: "marta" });
  marta.quests[2] = { ...marta.quests[2], id: "hashbury-marta-1207" };
  marta.boss = { ...marta.boss, unlock: { requiresQuestIds: ["hashbury-marta-q1", "hashbury-marta-q2", "hashbury-marta-451"] } };
  assert.deepEqual(registryProblems([marta]), ["hashbury-marta: boss-marta requires unknown quest hashbury-marta-451"]);
  const p1 = errandPack(1), p2 = errandPack(2);
  p2.quests[0] = { ...p2.quests[0], unlock: { requiresQuestIds: ["boss-e1"] } };
  assert.match(registryProblems([p1, p2]).join(), /from another pack/);
  assert.match(registryProblems([errandPack(1), errandPack(1, { key: "other" })]).join(), /errand 1 already belongs to hashbury-e1/);
  assert.match(registryProblems([{ ...errandPack(1), hashbury: { n: 10 } }]).join(), /exactly \{ "n": 1..9 \}/);
  assert.match(registryProblems([{ ...errandPack(1), island: { kind: "side", after: 1 } }]).join(), /either an island pack or a Hashbury errand/);
  assert.match(registryProblems([errandPack(1), { ...errandPack(1, { key: "dup" }), hashbury: { n: 2 }, quests: errandPack(1).quests }]).join(), /in both/);
});

test("registry checks: per-challenge rewards follow the approved split (DECISIONS #4, B12)", () => {
  assert.deepEqual(registryProblems([errandPack(4, { quests: 2 })]), [], "Quill: 40/13, 50/17, boss 210/70/1");
  const wrong = errandPack(4, { quests: 2 });
  wrong.quests[0] = { ...wrong.quests[0], rewards: { xp: 18, gold: 6 } };
  assert.deepEqual(registryProblems([wrong]), ["hashbury-e4: hashbury-e4-q1 rewards 18/6/0, want 40/13/0"]);
  const shardy = errandPack(1);
  shardy.boss = { ...shardy.boss, rewards: { xp: 105, gold: 35 } };
  assert.deepEqual(registryProblems([shardy]), ["hashbury-e1: boss boss-e1 rewards 105/35/0, want 105/35/1"]);
  assert.match(registryProblems([errandPack(7, { quests: 4 })]).join(), /no approved reward split for a 4-quest Medium questline/);
});
