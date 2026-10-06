import assert from "node:assert/strict";
import { test } from "node:test";
import { discoveredRegions, regionArt } from "../../lib/region-art.ts";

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
