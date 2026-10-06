import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PACK_CHALLENGE_IDS, parseRunRequest } from "../../lib/run-contract.ts";

/** Adding a region touches four lists; this keeps them in step with content/. */
const dir = (d: string) => readdirSync(d).filter((f) => f.endsWith(".json")).sort();
const packs = dir("content/server").map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")));

test("every region in content/ is registered in the app, the run contract and the runner", () => {
  assert.deepEqual(dir("content/public"), dir("content/server"));
  const publicPacks = readFileSync("lib/public-packs.ts", "utf8");
  const serverPacks = readFileSync("lib/quests.ts", "utf8");
  const runner = readFileSync("runner/private_pack.py", "utf8");
  for (const pack of packs) {
    assert.ok(publicPacks.includes(`content/public/${pack.slug}.json`), `lib/public-packs.ts imports ${pack.slug}`);
    assert.ok(serverPacks.includes(`content/server/${pack.slug}.json`), `lib/quests.ts imports ${pack.slug}`);
    assert.ok(runner.includes(`"${pack.slug}"`), `runner allowlist has ${pack.slug}`);
    assert.deepEqual([...PACK_CHALLENGE_IDS[pack.slug]].sort(), [...pack.quests, pack.boss].map((c: { id: string }) => c.id).sort(), `${pack.slug} challenge ids`);
  }
  assert.deepEqual(Object.keys(PACK_CHALLENGE_IDS).sort(), packs.map((p) => p.slug).sort());
});

test("challenge ids are unique across regions (progress is keyed by challenge id)", () => {
  const ids = packs.flatMap((pack) => [...pack.quests, pack.boss].map((c: { id: string }) => c.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("the run contract accepts each region's own challenges only", () => {
  const base = { source: "def f():\n    return 1\n", mode: "run" };
  for (const pack of packs) {
    const id = pack.boss.id;
    assert.equal(parseRunRequest({ ...base, packSlug: pack.slug, challengeId: id }).challengeId, id);
  }
  assert.throws(() => parseRunRequest({ ...base, packSlug: "made-up-region", challengeId: "x" }), /unknown pack/);
  assert.throws(() => parseRunRequest({ ...base, packSlug: "__proto__", challengeId: "x" }), /unknown pack/);
  assert.throws(() => parseRunRequest({ ...base, packSlug: packs[0].slug, challengeId: "not-a-quest" }), /unknown challenge/);
});
