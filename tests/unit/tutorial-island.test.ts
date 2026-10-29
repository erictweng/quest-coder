import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { islandEntries, islandLayout, requiredBossFor, shouldAskStart, splitPacks, visibleIslandPacks, type IslandPackLike } from "../../lib/tutorial-island.ts";

type Q = { id: string; unlock?: { requiresQuestIds?: string[] } };
const pack = (slug: string, island: IslandPackLike["island"], firstRequires: string[] = [], status = "validated"): IslandPackLike & { status: string } => ({
  slug, title: slug, status, island,
  quests: [{ id: `${slug}-q1`, unlock: { requiresQuestIds: firstRequires } }, { id: `${slug}-q2`, unlock: { requiresQuestIds: [`${slug}-q1`] } }],
  boss: { id: `${slug}-boss`, unlock: { requiresQuestIds: [`${slug}-q1`, `${slug}-q2`] } }
});

const dragon = pack("dragon", { kind: "questline", order: 1 });
const wobble = pack("wobble", { kind: "questline", order: 2 }, ["dragon-boss"]);
const joust = pack("joust", { kind: "questline", order: 4, finale: true }, ["wobble-boss"], "preview");
const goblin = pack("goblin", { kind: "side", after: 1 }, ["dragon-boss"]);
const forest: { slug: string; title: string; status?: string; island?: undefined; quests: Q[]; boss: Q } = { slug: "forest", title: "Forest", status: "validated", quests: [], boss: { id: "forest-boss" } };

test("island packs sit apart from the campaign chain, in questline order, side bosses last", () => {
  const { campaign, island } = splitPacks([forest, joust, goblin, dragon, wobble]);
  assert.deepEqual(campaign.map((p) => p.slug), ["forest"]);
  const layout = islandLayout(island as IslandPackLike[]);
  assert.deepEqual(layout.questlines.map((p) => p.slug), ["dragon", "wobble", "joust"]);
  assert.deepEqual(layout.sides.map((p) => p.slug), ["goblin"]);
});

test("questline N+1 requires questline N's boss (skipping questlines that don't exist yet); side bosses follow their questline", () => {
  const all = [joust, goblin, dragon, wobble];
  assert.equal(requiredBossFor(dragon, all), null);
  assert.equal(requiredBossFor(wobble, all), "dragon-boss");
  assert.equal(requiredBossFor(joust, all), "wobble-boss", "questline 3 is missing, so 4 follows 2");
  assert.equal(requiredBossFor(goblin, all), "dragon-boss");
  assert.equal(requiredBossFor(joust, [joust]), null, "the only questline opens from the start");
});

test("entries: open / locked (with the boss that opens it) / cleared", () => {
  const all = [dragon, wobble, joust, goblin];
  const fresh = islandEntries(all, {});
  assert.deepEqual(fresh.map((e) => [e.pack.slug, e.state, e.lockedBy]), [["dragon", "open", null], ["wobble", "locked", "dragon-boss"], ["joust", "locked", "wobble-boss"], ["goblin", "locked", "dragon-boss"]]);
  assert.deepEqual(fresh.map((e) => e.label), ["Questline 1", "Questline 2", "Questline 4 · Finale", "Optional side boss"]);
  const later = islandEntries(all, { "dragon-boss": true });
  assert.deepEqual(later.map((e) => e.state), ["cleared", "open", "locked", "open"]);
});

test("preview island packs are hidden unless preview mode is on", () => {
  assert.deepEqual(visibleIslandPacks([forest, joust, dragon], false).map((p) => p.slug), ["dragon"]);
  assert.deepEqual(visibleIslandPacks([forest, joust, dragon], true).map((p) => p.slug), ["joust", "dragon"]);
  assert.deepEqual(visibleIslandPacks([forest, joust], false), []);
});

test("only new players are asked where to start, once, and only when there's an island to play", () => {
  const fresh = { cleared: {}, attempts: {}, rewards: { xp: 0 } };
  assert.equal(shouldAskStart(fresh, true), true);
  assert.equal(shouldAskStart(fresh, false), false, "no island released: nothing to choose");
  assert.equal(shouldAskStart({ ...fresh, startChoice: "forest" }, true), false, "already answered");
  assert.equal(shouldAskStart({ ...fresh, cleared: { q: true } }, true), false, "existing player (clears)");
  assert.equal(shouldAskStart({ ...fresh, attempts: { q: [{}] } }, true), false, "existing player (attempts)");
  assert.equal(shouldAskStart({ ...fresh, rewards: { xp: 15 } }, true), false, "existing player (XP)");
  assert.equal(shouldAskStart({ ...fresh, attempts: { q: [] } }, true), true, "an empty history is still new");
});

// Content checks: the order above must match each pack's unlocks (the server only enforces unlock.requiresQuestIds).
// Problem sets (quests only, `problemSet`) are neither island packs nor campaign regions: lib/public-packs.ts keeps them apart.
const content = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8"))).filter((p) => !p.problemSet);

test("content: island unlocks follow the island order, and the Forest is never locked behind the island", () => {
  const { campaign, island } = splitPacks(content);
  const islandIds = new Set(island.flatMap((p) => [...p.quests, p.boss].map((c: { id: string }) => c.id)));
  for (const region of campaign) {
    for (const challenge of [...region.quests, region.boss]) {
      for (const id of challenge.unlock?.requiresQuestIds ?? []) assert.ok(!islandIds.has(id), `${challenge.id} must not need island quest ${id}`);
    }
  }
  for (const p of island) {
    const required = requiredBossFor(p, island);
    const first = p.quests[0] ?? p.boss;
    assert.deepEqual(first.unlock?.requiresQuestIds ?? [], required ? [required] : [], `${p.slug}: first quest unlock`);
    assert.ok(p.island.kind === "side" || Number.isInteger(p.island.order), `${p.slug}: island slot`);
  }
  assert.ok(island.filter((p) => p.island.finale).length <= 1, "at most one finale");
});
