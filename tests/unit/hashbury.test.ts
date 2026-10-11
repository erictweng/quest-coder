import assert from "node:assert/strict";
import { test } from "node:test";
import { HASHBURY, HASHBURY_BOSSES, LANES, addressOf, bossOnLane, hashWhy, hashburyStreets, laneFor, laneX, questRewardTable, stopLabel, stopOf } from "../../lib/hashbury.ts";
import { BOSS_SCALE, bossBoxes, hashburyTown, routeTo } from "../../lib/hashbury-town.ts";
import { HOUSE_KEYS, gridDims, toGrey, townSprite } from "../../lib/hashbury-sprites.ts";
import { regionLabel } from "../../lib/region-art.ts";

test("nine bosses in quest order, each on its own lane", () => {
  assert.equal(HASHBURY_BOSSES.length, 9);
  assert.deepEqual(HASHBURY_BOSSES.map((b) => b.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const lanes = HASHBURY_BOSSES.map((b) => b.lane);
  assert.equal(new Set(lanes).size, LANES, "lanes are distinct (no collisions)");
  for (const b of HASHBURY_BOSSES) assert.equal(b.lane, laneFor(b.key));
});

test("lane = first letter's number (A = 1 … Z = 26) mod 9, matching the approved table", () => {
  assert.equal(laneFor("A"), 1);
  assert.equal(laneFor("I"), 0);
  assert.equal(laneFor("z"), 26 % 9);
  assert.throws(() => laneFor("9 lives"));
  const table: Record<number, [string, number, string]> = {
    0: ["Rosalind", 8, "Queen's Garden"], 1: ["Sir Coo", 6, "Pigeon Loft"], 2: ["Bramble", 1, "Bramble's Ticket Booth"],
    3: ["Chef Pepperpot", 7, "The Gilded Ladle"], 4: ["Marta", 5, "The Hungry Hog"], 5: ["Ned", 9, "Old Ned's Ferry"],
    6: ["Fizzwick", 2, "Fizzwick's Alchemy"], 7: ["Pennywhistle", 3, "Pennywhistle's Shop"], 8: ["Quill", 4, "Post Office"]
  };
  for (const [lane, [key, n, building]] of Object.entries(table)) {
    const b = bossOnLane(Number(lane));
    assert.deepEqual([b.key, b.n, b.building], [key, n, building], `lane ${lane}`);
  }
  assert.equal(hashWhy("Chef Pepperpot"), "C = 3, 3 mod 9 = 3");
});

test("rewards: bosses 1-3 are easy (150 XP / 50 Gold), 4-9 medium (300 / 100), one Shard each", () => {
  for (const b of HASHBURY_BOSSES) {
    const easy = b.n <= 3;
    assert.equal(b.difficulty, easy ? "Easy" : "Medium");
    assert.deepEqual(b.rewards, easy ? { xp: 150, gold: 50, shards: 1 } : { xp: 300, gold: 100, shards: 1 });
    assert.equal(b.quests.reduce((s, q) => s + q.xp, b.boss.xp), b.rewards.xp);
    assert.equal(b.boss.xp, easy ? 105 : 210, "boss = 70% of the questline");
    assert.ok(b.quests.length === 2 || b.quests.length === 3);
  }
  assert.equal(HASHBURY_BOSSES.reduce((s, b) => s + b.rewards.xp, 0), 2250);
  assert.equal(HASHBURY_BOSSES.reduce((s, b) => s + b.rewards.gold, 0), 750);
  assert.equal(HASHBURY_BOSSES.reduce((s, b) => s + b.rewards.shards, 0), 9);
});

test("rewards: the approved per-quest split by class (DECISIONS #4, B12), 24 quests + 9 bosses = 33", () => {
  const steps = (n: number) => { const b = HASHBURY_BOSSES[n - 1]; return [...b.quests.map((q) => [q.xp, q.gold]), [b.boss.xp, b.boss.gold]]; };
  assert.deepEqual(HASHBURY_BOSSES.map((b) => b.quests.length), [3, 3, 3, 2, 3, 2, 3, 3, 2], "the manifest's quest counts");
  assert.equal(HASHBURY_BOSSES.reduce((s, b) => s + b.quests.length + 1, 0), 33);
  for (const n of [1, 2, 3]) assert.deepEqual(steps(n), [[12, 4], [15, 5], [18, 6], [105, 35]], `Easy 3-quest line ${n}`);
  for (const n of [4, 6, 9]) assert.deepEqual(steps(n), [[40, 13], [50, 17], [210, 70]], `Medium 2-quest line ${n} (not the 4-quest table)`);
  for (const n of [5, 7, 8]) assert.deepEqual(steps(n), [[25, 8], [30, 10], [35, 12], [210, 70]], `Medium 3-quest line ${n}`);
  assert.deepEqual(questRewardTable("Easy", 2), [[20, 7], [25, 8]]);
  assert.throws(() => questRewardTable("Medium", 4), /no approved reward split/, "no silent fallback to another table");
});

test("boss 1 is Bramble's Ticket Booth on Lane 2; the finale is Old Ned's Ferry outside the south gate", () => {
  const b1 = HASHBURY_BOSSES[0], b9 = HASHBURY_BOSSES[8];
  assert.equal(b1.building, "Bramble's Ticket Booth");
  assert.equal(b1.title, "The Forged Tickets");
  assert.equal(stopOf(b1).x, laneX(2));
  assert.ok(stopOf(b9).y > HASHBURY.walls.y1, "the ferry is outside the walls");
  assert.equal(stopLabel(b1, "soon"), "Hashbury, Boss 1, Bramble's Ticket Booth: The Forged Tickets, coming soon");
});

test("addresses match the town plan (the chain of houses down each lane, then the boss's door)", () => {
  const town = hashburyTown();
  for (const b of HASHBURY_BOSSES) assert.equal(b.house, town.chains[b.lane] + 1, `${b.building}: ${addressOf(b)}`);
  // Lane 5 is the full lane: houses on both sides before the ferry.
  assert.ok(town.chains[5] >= 5);
  for (const n of town.numbers) assert.match(n.t, /^[0-8]·[0-9]+$/);
});

test("the town plan is deterministic and nothing overlaps a boss, its label or a street", () => {
  const town = hashburyTown();
  assert.ok(town.items.filter((i) => HOUSE_KEYS.includes(i.name)).length >= 55, "about 60 houses");
  const box = (it: { name: string; x: number; y: number; scale: number }) => { const d = gridDims(it.name); return { x0: it.x - (d.w * it.scale) / 2, y0: it.y - (d.h * it.scale) / 2, x1: it.x + (d.w * it.scale) / 2, y1: it.y + (d.h * it.scale) / 2 }; };
  const hit = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const solid = town.items.filter((i) => !i.cls); // townsfolk stand on the streets on purpose
  for (const it of solid) {
    const r = box(it);
    for (const b of [...town.bossRects, ...town.labelRects]) assert.ok(!hit(r, b), `${it.name} at ${it.x},${it.y} overlaps a boss or label`);
    for (const s of hashburyStreets()) assert.ok(!hit(r, s), `${it.name} at ${it.x},${it.y} sits on a street`);
  }
  for (let i = 0; i < solid.length; i += 1) for (let j = i + 1; j < solid.length; j += 1) assert.ok(!hit(box(solid[i]), box(solid[j])), `${solid[i].name}/${solid[j].name} overlap`);
  // Inside the walls.
  const w = HASHBURY.walls;
  for (const it of solid) assert.ok(it.x > w.x0 && it.x < w.x1 && it.y > w.y0 && it.y < w.y1);
  // Boss buildings keep apart.
  const rects = HASHBURY_BOSSES.filter((b) => b.lane !== 5).map((b) => bossBoxes(b.n));
  for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) assert.ok(!hit(rects[i].bld, rects[j].bld) && !hit(rects[i].tag, rects[j].tag));
  assert.ok(BOSS_SCALE >= 4);
});

test("the gold route walks in the east gate, along the avenue and straight down the lane", () => {
  const r = routeTo(5);
  assert.deepEqual(r[0], { x: 1290, y: 824 });
  assert.equal(r[1].x, laneX(4));
  assert.equal(r[2].x, laneX(4));
  const ferry = routeTo(9);
  assert.equal(ferry[1].x, HASHBURY.southGate.x);
});

test("town sprites: houses come in 4 roof colours × 5 shapes; locked buildings turn grey, not transparent", () => {
  assert.equal(HOUSE_KEYS.length, 20);
  for (const b of HASHBURY_BOSSES) assert.ok(townSprite(b.sprite).rows.length > 8);
  assert.match(toGrey("#B8323C"), /^#[0-9a-f]{6}$/);
  assert.equal(townSprite("h00").smoke, 3, "chimney smoke rows are marked so they can drift");
});

test("region labels: the Forest is a side quest, the Spun Vault is Region 2 (Hashbury is Region 1)", () => {
  const slugs = ["forest-of-patience-climbing-stairs", "spun-vault-binary-search", "next-region"];
  assert.equal(regionLabel(slugs, 0), "Side quest");
  assert.equal(regionLabel(slugs, 1), "Region 2");
  assert.equal(regionLabel(slugs, 2), "Region 3");
});

test("map quest and boss titles match each errand's pack, in order", async () => {
  const { readFileSync } = await import("node:fs");
  const packOf: Record<string, string> = { "Sir Coo": "coo", "Chef Pepperpot": "pepperpot" };
  for (const b of HASHBURY_BOSSES) {
    const slug = packOf[b.key] ?? b.key.toLowerCase();
    const pack = JSON.parse(readFileSync(new URL(`../../content/public/hashbury-${slug}.json`, import.meta.url), "utf8"));
    assert.deepEqual(b.quests.map((q) => q.title), pack.quests.map((q: { title: string }) => q.title), `errand ${b.n} quests`);
    assert.equal(b.boss.title, pack.boss.title, `errand ${b.n} boss`);
  }
});

test("endSentence: one full stop, never after ? or !", async () => {
  const { endSentence } = await import("../../lib/hashbury.ts");
  assert.equal(endSentence("The keeper's ledger"), "The keeper's ledger.");
  assert.equal(endSentence("Which Way Does the Taste Point?"), "Which Way Does the Taste Point?");
  assert.equal(endSentence("Stop!"), "Stop!");
  assert.equal(endSentence("Done."), "Done.");
});
