import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ullaRoutes, ullaRouteNodes, ullaMapPose } from "../../lib/ulla-paths.ts";
const pack = JSON.parse(readFileSync(new URL("../../content/server/forest-of-patience-climbing-stairs.json", import.meta.url), "utf8"));
test("Ulla: a fixed destination and downward-only movement bound the routes", () => {
  assert.deepEqual(ullaRoutes(2, 1), ["LR", "RL"]);
  assert.deepEqual(ullaRoutes(0, 0), [""]);
  assert.deepEqual(ullaRoutes(6, 0), ["LLLLLL"]);
  assert.deepEqual(ullaRoutes(6, 6), ["RRRRRR"]);
  const routes = ullaRoutes(6, 3);
  assert.equal(routes.length, 20); assert.equal(new Set(routes).size, 20);
  for (const route of routes) {
    assert.equal(route.length, 6);
    assert.equal([...route].filter(c => c === "R").length, 3);
    const nodes = ullaRouteNodes(route);
    assert.deepEqual(nodes.at(-1), { row: 6, position: 3 });
    nodes.slice(1).forEach((n, i) => { assert.equal(n.row, nodes[i].row + 1); assert.ok(n.position === nodes[i].position || n.position === nodes[i].position + 1); });
  }
  assert.deepEqual(ullaRouteNodes("LL").at(-1), { row: 2, position: 0 });
  assert.deepEqual(ullaRouteNodes("RR").at(-1), { row: 2, position: 2 });
  assert.deepEqual(ullaRoutes(30, 15), [], "illustration helper cannot expand the real large grading inputs");
});
test("Ulla: route scenes are deterministic, keep the cave fixed, and finish at it", () => {
  for (const action of ["goal", "movement", "route-left", "route-right", "cave-six", "notebook"]) {
    assert.deepEqual(ullaMapPose(action, .4), ullaMapPose(action, .4));
    assert.equal(ullaMapPose(action, -1).u, 0); assert.equal(ullaMapPose(action, 2).u, 1);
    if (["goal", "movement"].includes(action)) continue;
    const p = ullaMapPose(action, 1);
    assert.equal(p.fraction, 1);
    assert.deepEqual(p.nodes.at(-1), { row: p.rows, position: p.position });
  }
});
test("Q2 states the goal and limiter before teaching the optimization", () => {
  const q = pack.quests[1];
  assert.match(q.problem.statement, /Return a number, not directions/);
  assert.match(q.problem.statement, /Once you reach the cave’s row, the journey ends/);
  assert.match(q.problem.gamifiedStatement, /Exactly what I remembered/);
  assert.match(q.problem.gamifiedStatement, /20 different orders/);
  assert.deepEqual(q.story.example.slice(0, 2).map((e: { result: string }) => e.result), ["2", "20"]);
  assert.equal(q.tests.run.find((c: { id: string }) => c.id === "fork-6-3").expected, 20);
  assert.equal(q.tests.replayCaseId, "fork-4-2");
});
