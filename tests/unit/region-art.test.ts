import assert from "node:assert/strict";
import { test } from "node:test";
import { discoveredRegions, hashburyFinaleBossId, regionArt } from "../../lib/region-art.ts";

const packs = [{ slug: "a", boss: { id: "boss-a" } }, { slug: "b", boss: { id: "boss-b" } }, { slug: "c", boss: { id: "boss-c" } }];

test("regions are discovered one boss at a time", () => {
  assert.deepEqual(discoveredRegions(packs, {}).map((p) => p.slug), ["a"]);
  assert.deepEqual(discoveredRegions(packs, { "boss-a": true }).map((p) => p.slug), ["a", "b"]);
  assert.deepEqual(discoveredRegions(packs, { "boss-a": true, "boss-b": true }).map((p) => p.slug), ["a", "b", "c"]);
  assert.deepEqual(discoveredRegions(packs, { "boss-b": true }).map((p) => p.slug), ["a"], "skipping a boss reveals nothing");
});

test("each region has its own look; unknown ones fall back to the forest", () => {
  assert.equal(regionArt("spun-vault-binary-search").prop, "chest");
  assert.equal(regionArt("spun-vault-binary-search").town, "Odo's Keep");
  assert.equal(regionArt("made-up").tile, "forest");
});

// ── the Spun Vault switch (docs/HASHBURY.md) ──────────────────────────────────────────────────────────────────
const forest = { slug: "forest-of-patience-climbing-stairs", status: "validated", quests: [{ id: "patience-pip-nests" }], boss: { id: "boss-old-bramblehorn" } };
const vault = { slug: "spun-vault-binary-search", status: "validated", quests: [{ id: "vault-keepers-ledger" }], boss: { id: "boss-mimic-king" } };
const later = { slug: "later-region", status: "validated", quests: [{ id: "later-q1" }], boss: { id: "boss-later" } };
const errand = (n: number, status = "validated") => ({ slug: `hashbury-e${n}`, status, hashbury: { n }, quests: [{ id: `hashbury-e${n}-q1` }], boss: { id: `boss-e${n}` } });
const slugs = (list: { slug: string }[]) => list.map((p) => p.slug);

test("Vault switch off (finale not released): exactly today's chain, errand packs never become regions", () => {
  for (const extra of [[], [errand(1)], [errand(1), errand(9, "preview")]]) {
    const packs = [forest, vault, later, ...extra];
    assert.deepEqual(slugs(discoveredRegions(packs, {})), [forest.slug]);
    assert.deepEqual(slugs(discoveredRegions(packs, { "boss-old-bramblehorn": true })), [forest.slug, vault.slug]);
    assert.deepEqual(slugs(discoveredRegions(packs, { "boss-old-bramblehorn": true, "boss-mimic-king": true })), [forest.slug, vault.slug, later.slug]);
    assert.deepEqual(slugs(discoveredRegions(packs, { "boss-e9": true })), [forest.slug], "the finale's boss means nothing until it is released");
  }
  assert.equal(hashburyFinaleBossId([forest, vault, errand(9, "preview")]), null);
});

test("Vault switch on (finale released): the Forest is always open, the Vault needs the finale's boss", () => {
  const packs = [forest, vault, later, errand(1), errand(9)];
  assert.equal(hashburyFinaleBossId(packs), "boss-e9");
  assert.deepEqual(slugs(discoveredRegions(packs, {})), [forest.slug]);
  assert.deepEqual(slugs(discoveredRegions(packs, { "boss-old-bramblehorn": true })), [forest.slug], "Bramblehorn no longer opens the Vault");
  assert.deepEqual(slugs(discoveredRegions(packs, { "boss-e9": true })), [forest.slug, vault.slug]);
  assert.deepEqual(slugs(discoveredRegions(packs, { "boss-e9": true, "boss-mimic-king": true })), [forest.slug, vault.slug, later.slug]);
  assert.deepEqual(slugs(discoveredRegions(packs, { "boss-old-bramblehorn": true, "vault-keepers-ledger": true })), [forest.slug, vault.slug], "a Vault already reached stays open");
  // The caller may pass the finale explicitly when its list holds no errand packs.
  assert.deepEqual(slugs(discoveredRegions([forest, vault], { "boss-e9": true }, "boss-e9")), [forest.slug, vault.slug]);
  assert.deepEqual(slugs(discoveredRegions([forest, vault], { "boss-old-bramblehorn": true }, null)), [forest.slug, vault.slug]);
});
