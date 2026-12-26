import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { errandsFromPacks, registryProblems, type HashburyPackLike } from "../../lib/hashbury-errands.ts";
import { PACK_CHALLENGE_IDS, parseRunRequest } from "../../lib/run-contract.ts";

/** Adding a region touches four lists; this keeps them in step with content/. */
const dir = (d: string) => readdirSync(d).filter((f) => f.endsWith(".json")).sort();
const packs = dir("content/server").map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")));
const fixture = JSON.parse(readFileSync("tests/fixtures/hashbury/hashbury-fixture.json", "utf8"));
/** A region's quests then its boss; a problem set (`problemSet`) has quests only. */
const challengeIds = (pack: { quests: { id: string }[]; boss?: { id: string } }) => [...pack.quests, ...(pack.boss ? [pack.boss] : [])].map((c) => c.id);
const regions = packs.filter((p) => !p.problemSet);

test("every region in content/ is registered in the app, the run contract and the runner", () => {
  assert.deepEqual(dir("content/public"), dir("content/server"));
  const publicPacks = readFileSync("lib/public-packs.ts", "utf8");
  const serverPacks = readFileSync("lib/quests.ts", "utf8");
  const runner = readFileSync("runner/private_pack.py", "utf8");
  for (const pack of packs) {
    assert.ok(publicPacks.includes(`content/public/${pack.slug}.json`), `lib/public-packs.ts imports ${pack.slug}`);
    assert.ok(serverPacks.includes(`content/server/${pack.slug}.json`), `lib/quests.ts imports ${pack.slug}`);
    assert.ok(runner.includes(`"${pack.slug}"`), `runner allowlist has ${pack.slug}`);
    assert.deepEqual([...PACK_CHALLENGE_IDS[pack.slug]].sort(), challengeIds(pack).sort(), `${pack.slug} challenge ids`);
  }
  assert.deepEqual(Object.keys(PACK_CHALLENGE_IDS).sort(), packs.map((p) => p.slug).sort());
});

test("challenge ids are unique across regions (progress is keyed by challenge id)", () => {
  const ids = packs.flatMap(challengeIds);
  assert.equal(new Set(ids).size, ids.length);
});

test("the run contract accepts each region's own challenges only", () => {
  const base = { source: "def f():\n    return 1\n", mode: "run" };
  for (const pack of packs) {
    const id = challengeIds(pack).at(-1)!;
    assert.equal(parseRunRequest({ ...base, packSlug: pack.slug, challengeId: id }).challengeId, id);
  }
  assert.throws(() => parseRunRequest({ ...base, packSlug: "made-up-region", challengeId: "x" }), /unknown pack/);
  assert.throws(() => parseRunRequest({ ...base, packSlug: "__proto__", challengeId: "x" }), /unknown pack/);
  assert.throws(() => parseRunRequest({ ...base, packSlug: packs[0].slug, challengeId: "not-a-quest" }), /unknown challenge/);
});

// ── Hashbury errand packs (0–9 of them; docs/HASHBURY.md "Add an errand") ─────────────────────────────────────

test("registry checks pass on content/: every required id exists, markers and errand rewards are valid", () => {
  assert.deepEqual(registryProblems(regions as HashburyPackLike[]), []);
});

test("problem sets: quests only (no boss, story, island or errand marker), every quest open, ids unique with the regions", () => {
  const sets = packs.filter((p) => p.problemSet);
  assert.deepEqual(sets.map((p) => p.slug).sort(), ["problems-1d-dp", "problems-2d-dp", "problems-advanced-graphs", "problems-backtracking", "problems-binary-search", "problems-bit-manipulation", "problems-graphs", "problems-graphs-pylearn", "problems-greedy", "problems-heap", "problems-intervals", "problems-math-geometry", "problems-sliding-window", "problems-stack", "problems-tries", "problems-two-pointers"]);
  for (const set of sets) {
    assert.deepEqual(Object.keys(set.problemSet), ["category"]);
    for (const key of ["boss", "story", "island", "hashbury", "review"]) assert.equal(set[key], undefined, `${set.slug} has no ${key}`);
    for (const quest of set.quests) assert.deepEqual(quest.unlock.requiresQuestIds, [], `${quest.id} is open`);
  }
  const ids = packs.flatMap(challengeIds);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(PACK_CHALLENGE_IDS["problems-graphs"], ["lc-200-number-of-islands"]);
  for (const set of sets) assert.deepEqual(PACK_CHALLENGE_IDS[set.slug], set.quests.map((q: any) => q.id), `${set.slug} ids`);
  // Problem sets are imported after the island packs and before the Hashbury errands (errand-order test above).
  const publicPacks = readFileSync("lib/public-packs.ts", "utf8");
  assert.ok(/PROBLEM_SET_PACKS = \[[^\]]*problemsGraphs[^\]]*\]/.test(publicPacks), "lib/public-packs.ts keeps problem sets out of PUBLIC_PACKS");
  assert.ok(!/PUBLIC_PACKS = \[[^\]]*problemsGraphs/.test(publicPacks), "a problem set is not a region");
});

test("Hashbury errands in content/ are registered in errand order, after every other region", () => {
  const errands = packs.filter((p) => p.hashbury !== undefined);
  for (const [file, kind] of [["lib/public-packs.ts", "public"], ["lib/quests.ts", "server"]]) {
    const text = readFileSync(file, "utf8");
    const at = (p: { slug: string }) => text.indexOf(`content/${kind}/${p.slug}.json`);
    if (errands.length) assert.ok(Math.min(...errands.map(at)) > Math.max(...regions.filter((p) => p.hashbury === undefined).map(at)), `${file}: errands after the regions`);
    assert.deepEqual(errands.slice().sort((a, b) => at(a) - at(b)).map((p) => p.hashbury.n), errands.map((p) => p.hashbury.n).sort((a, b) => a - b), `${file}: errand order`);
  }
  assert.equal(errandsFromPacks(packs, { includePreview: true }).length, errands.length);
});

test("one errand registered (the test fixture): checks pass, and it grades only through an explicit allowlist", () => {
  assert.equal(fixture.status, "preview");
  assert.deepEqual(fixture.hashbury, { n: 1 });
  // On a test server the fixture stands in for the registered errand 1 (lib/quests.ts shadowedBy).
  const others = regions.filter((p) => p.hashbury?.n !== 1);
  assert.deepEqual(registryProblems([...others, fixture] as HashburyPackLike[]), []);
  const [errand] = errandsFromPacks([...others, fixture], { includePreview: true });
  assert.deepEqual(errand.steps.map((s) => s.challengeId), ["hashbury-fixture-a", "hashbury-fixture-b", "boss-hashbury-fixture"]);
  assert.deepEqual(errandsFromPacks([...others, fixture]).filter((e) => e.packSlug === fixture.slug), [], "preview: hidden from players");
  const base = { source: "def f():\n    return 1\n", mode: "submit", packSlug: fixture.slug, challengeId: fixture.boss.id };
  assert.throws(() => parseRunRequest(base), /unknown pack/, "not in the production run contract");
  const withTest = { ...PACK_CHALLENGE_IDS, [fixture.slug]: challengeIds(fixture) };
  assert.equal(parseRunRequest(base, withTest).challengeId, fixture.boss.id);
});

test("the fixture never enters production packs or registries", () => {
  assert.ok(![...dir("content/server"), ...dir("content/public")].some((f) => f.includes("fixture")));
  for (const file of ["lib/public-packs.ts", "lib/quests.ts", "lib/run-contract.ts", "runner/private_pack.py", "scripts/private_pack.py"]) {
    assert.ok(!readFileSync(file, "utf8").includes("hashbury-fixture"), `${file} names no fixture`);
  }
});
