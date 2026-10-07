import assert from "node:assert/strict";
import { test } from "node:test";
import { CELL, FOG_SIGNS, FRAME_GAP, GRID_H, GRID_W, ISLAND_SLOT, REGION_SLOTS, ROLL_MAX, ROLL_MIN, SHIFT, WORLD_H, WORLD_W, ZOOM_MAX, ZOOM_MIN, clampCamera, drawTerrain, questlinePoints, rollMetrics, rollState, toScreen, tornEdge, treesAround } from "../../lib/world-map.ts";
import { HASHBURY, HASHBURY_BOSSES, stopOf } from "../../lib/hashbury.ts";

test("questline points use the slot path and always end at the boss", () => {
  const slot = REGION_SLOTS[0];
  const four = questlinePoints(slot, 4);
  assert.equal(four.length, 4);
  assert.deepEqual(four.slice(0, 3), slot.path.slice(0, 3));
  assert.deepEqual(four[3], slot.path[slot.path.length - 1]);
  // Longer questlines spread along the same path, boss last.
  const nine = questlinePoints(slot, 9);
  assert.equal(nine.length, 9);
  assert.deepEqual(nine[8], slot.path[slot.path.length - 1]);
  assert.equal(questlinePoints(slot, 0).length, 0);
});

test("the camera stays inside the world and within the zoom limits", () => {
  const far = clampCamera({ cx: -500, cy: 99999, zoom: 9 }, 1200, 800);
  assert.equal(far.zoom, ZOOM_MAX);
  assert.ok(far.cx >= 1200 / 2 / far.zoom && far.cy <= WORLD_H - 800 / 2 / far.zoom);
  // Zoomed out past the world size: the camera centres the world.
  const wide = clampCamera({ cx: 0, cy: 0, zoom: 0.01 }, 5000, 4000);
  assert.equal(wide.zoom, ZOOM_MIN);
  assert.deepEqual([wide.cx, wide.cy], [WORLD_W / 2, WORLD_H / 2]);
  assert.deepEqual(toScreen({ x: 100, y: 50 }, { cx: 100, cy: 50, zoom: 2 }, 800, 600), { x: 400, y: 300 });
});

test("rolling: the map winds up first, then the bulletin scrolls", () => {
  const m = rollMetrics({ viewportH: 900, navH: 110, peek: 46, tabBar: 0, bulletinH: 2000 });
  assert.equal(m.mapH, 900 - 110 + 4 - 46);
  assert.equal(m.roll, m.mapH + 14);
  assert.ok(m.scrollHeight > 900 + m.roll, "a long bulletin adds scroll length");
  assert.deepEqual(rollState(-20, 500), { rolled: 0, progress: 0, bulletinOffset: 0, rollH: ROLL_MIN, bulletinY: ROLL_MIN });
  assert.deepEqual(rollState(250, 500), { rolled: 250, progress: 0.5, bulletinOffset: 0, rollH: 19, bulletinY: 19 });
  assert.deepEqual(rollState(700, 500), { rolled: 500, progress: 1, bulletinOffset: 200, rollH: ROLL_MAX, bulletinY: ROLL_MAX - 200 });
  // Tiny screens still get a usable map.
  assert.equal(rollMetrics({ viewportH: 300, navH: 120, peek: 34, tabBar: 64, bulletinH: 0 }).mapH, 320);
});

test("the bulletin hangs from the roll: it moves 1px at a time and never jumps when the roll finishes", () => {
  const roll = 754;
  let prev = rollState(0, roll).bulletinY;
  for (let y = 1; y <= roll + 200; y++) {
    const s = rollState(y, roll);
    assert.equal(s.bulletinY, s.rollH - s.bulletinOffset, "board top = bottom of the roll");
    assert.ok(Math.abs(s.bulletinY - prev) <= 1, `jump of ${s.bulletinY - prev}px at scroll ${y}`);
    prev = s.bulletinY;
  }
});

test("scrolled to the end, the board's bottom edge sits one frame gap above the screen's bottom", () => {
  for (const [viewportH, navH, tabBar, gap] of [[900, 104, 0, FRAME_GAP], [915, 60, 64, 8]]) {
    const bulletinH = 2400;
    const m = rollMetrics({ viewportH, navH, peek: 46, tabBar, bulletinH, gap });
    const s = rollState(m.scrollHeight - viewportH, m.roll);
    const boardBottom = navH - 4 + s.bulletinY + bulletinH;
    assert.equal(boardBottom, viewportH - tabBar - gap);
  }
});

test("the terrain is deterministic and the torn edge is a valid polygon", () => {
  const a = drawTerrain([REGION_SLOTS[0].centre], ISLAND_SLOT.centre);
  const b = drawTerrain([REGION_SLOTS[0].centre], ISLAND_SLOT.centre);
  assert.equal(a.length, GRID_W * GRID_H * 4);
  assert.deepEqual(a, b);
  const edge = tornEdge(1200, 800);
  assert.match(edge, /^polygon\(0 0,1200px 0,/);
  assert.ok(!edge.includes("NaN"));
});

test("the world is 1,120 px wider (west) and every old slot moved with it", () => {
  assert.equal(GRID_W, 470);
  assert.equal(SHIFT, 1120);
  assert.equal(WORLD_W, 3760);
  assert.equal(WORLD_H, 1600);
  // Pre-widening coordinates + 1120 (Forest, Spun Vault, Tutorial Island, fog signs).
  assert.deepEqual(REGION_SLOTS[0].centre, { x: 944 + 1120, y: 832 });
  assert.deepEqual(REGION_SLOTS[0].path[5], { x: 1170 + 1120, y: 740 });
  assert.deepEqual(REGION_SLOTS[1].sign, { x: 1640 + 1120, y: 190 });
  assert.deepEqual(ISLAND_SLOT.centre, { x: 2330 + 1120, y: 1330 });
  assert.deepEqual(FOG_SIGNS.find((f) => f.name === "??? Peaks")!.at, { x: 1720 + 1120, y: 230 });
  assert.ok(FOG_SIGNS.some((f) => f.name === "??? Fens" && f.at.x < HASHBURY.walls.x0));
  // Everything still fits in the world.
  const all = [...REGION_SLOTS.flatMap((s) => [s.centre, s.sign, s.town, ...s.path]), ISLAND_SLOT.centre, ISLAND_SLOT.sign, ISLAND_SLOT.dock, ...ISLAND_SLOT.stops, ...FOG_SIGNS.map((f) => f.at)];
  for (const p of all) assert.ok(p.x > 0 && p.x < WORLD_W && p.y > 0 && p.y < WORLD_H, JSON.stringify(p));
});

test("no slot overlaps Hashbury or another slot", () => {
  const w = HASHBURY.walls;
  const slots = [...REGION_SLOTS.map((s) => [s.centre, s.sign, s.town, ...s.path]), [ISLAND_SLOT.sign, ISLAND_SLOT.dock, ...ISLAND_SLOT.stops]];
  for (const pts of slots) for (const p of pts) assert.ok(p.x > w.x1 + 150 || p.y > w.y1 + 150, `slot point ${JSON.stringify(p)} sits in Hashbury`);
  // Stops of different places keep apart (labels need room).
  const stops = [...REGION_SLOTS.flatMap((s) => questlinePoints(s, 4)), ...ISLAND_SLOT.stops, ...HASHBURY_BOSSES.map(stopOf)];
  for (let i = 0; i < stops.length; i += 1) for (let j = i + 1; j < stops.length; j += 1) assert.ok(Math.hypot(stops[i].x - stops[j].x, stops[i].y - stops[j].y) >= 70, `${JSON.stringify(stops[i])} vs ${JSON.stringify(stops[j])}`);
});

test("the east of the map keeps its shape: the same features sit at the shifted cells", () => {
  const px = drawTerrain([], undefined);
  const at = (x: number, y: number) => { const i = (Math.floor(y / CELL) * GRID_W + Math.floor(x / CELL)) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  const sea = (c: number[]) => c[2] > c[0] && c[2] - c[0] > 10; // the sea is blue-grey, land is parchment/green
  // Far east is sea, as before (old x 2600 → 3720); the Forest's centre is land.
  assert.ok(sea(at(3720, 600)) || at(3720, 600)[0] < 140, "east coast");
  assert.ok(!sea(at(REGION_SLOTS[0].centre.x, REGION_SLOTS[0].centre.y)));
  // The new west strip is sea; Hashbury's walls are stone grey; the avenue is a road.
  assert.ok(sea(at(4, 800)) || at(4, 800)[0] < 140);
  const wall = at(HASHBURY.walls.x0 + 4, 700);
  assert.ok(Math.abs(wall[0] - wall[2]) < 30, `wall ${wall}`);
});

test("trees around the Forest still keep clear of its stops after the shift", () => {
  const slot = REGION_SLOTS[0];
  const stops = questlinePoints(slot, 4);
  const trees = treesAround(slot, stops);
  assert.ok(trees.length > 10);
  for (const t of trees) for (const s of stops) assert.ok(Math.hypot(t.x - s.x, t.y - s.y) >= 95);
  for (const t of trees) assert.ok(t.x > HASHBURY.walls.x1, "no forest tree inside Hashbury");
});
