import assert from "node:assert/strict";
import { test } from "node:test";
import { GRID_H, GRID_W, REGION_SLOTS, WORLD_H, WORLD_W, ZOOM_MAX, ZOOM_MIN, clampCamera, drawTerrain, questlinePoints, rollMetrics, rollState, toScreen, tornEdge } from "../../lib/world-map.ts";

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
  assert.deepEqual(rollState(-20, 500), { rolled: 0, progress: 0, bulletinOffset: 0 });
  assert.deepEqual(rollState(250, 500), { rolled: 250, progress: 0.5, bulletinOffset: 0 });
  assert.deepEqual(rollState(700, 500), { rolled: 500, progress: 1, bulletinOffset: 200 });
  // Tiny screens still get a usable map.
  assert.equal(rollMetrics({ viewportH: 300, navH: 120, peek: 34, tabBar: 64, bulletinH: 0 }).mapH, 320);
});

test("the terrain is deterministic and the torn edge is a valid polygon", () => {
  const a = drawTerrain([{ x: 944, y: 832 }]);
  const b = drawTerrain([{ x: 944, y: 832 }]);
  assert.equal(a.length, GRID_W * GRID_H * 4);
  assert.deepEqual(a.slice(0, 400), b.slice(0, 400));
  const edge = tornEdge(1200, 800);
  assert.match(edge, /^polygon\(0 0,1200px 0,/);
  assert.ok(!edge.includes("NaN"));
});
