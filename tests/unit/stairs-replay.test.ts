import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildStairs, formatCount, stairsPace, ways } from "../../lib/stairs-replay.ts";

// Real timelines recorded by runner/quest_runner.py (see tests/unit/fixtures/stairs-replays.json).
const replays = JSON.parse(readFileSync("tests/unit/fixtures/stairs-replays.json", "utf8"));
const at = (name: string, cursor: number) => buildStairs(replays[name], replays[name].events, cursor);
const last = (name: string) => at(name, replays[name].events.length - 1);
const route = [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

test("ways() counts 1- and 2-step routes", () => {
  assert.deepEqual(route.map((_, k) => ways(k)), route);
});

test("two-slot loop: steps fill from the pouch, each with the 1-hop + 2-jump that made it", () => {
  const end = last("loop_ok");
  assert.equal(end.mode, "loop");
  assert.deepEqual(end.steps, route);
  assert.equal(end.knight, 10);
  assert.deepEqual(end.pouch, { a: 55, b: 89, names: ["a", "b"] });
  assert.equal(end.outcome?.kind, "passed");
  assert.equal(end.firstWrong, null);

  // Find the cursor where step 6 is written.
  const events = replays.loop_ok.events;
  const index = events.findIndex((_: unknown, i: number) => at("loop_ok", i).jump?.to === 6);
  const model = at("loop_ok", index);
  assert.deepEqual(model.jump, { to: 6, oneFrom: 5, oneValue: 8, twoFrom: 4, twoValue: 5, sum: 13 });
  assert.match(model.caption, /Step 6: a 1-hop from step 5 \(8\) \+ a 2-jump from step 4 \(5\) = 13/);
  assert.equal(model.steps[7], null);
  assert.equal(model.outcome, null);
});

test("a wrong answer is marked on the exact step where the count went wrong", () => {
  const end = last("loop_wrong");
  assert.equal(end.firstWrong, 6);
  assert.equal(end.steps[6], 14);
  assert.deepEqual(end.outcome, { kind: "wrong", actual: 94, expected: 89 });
  // Before step 6 is written, nothing is wrong yet.
  const before = replays.loop_wrong.events.findIndex((_: unknown, i: number) => at("loop_wrong", i).steps[6] !== null) - 1;
  assert.equal(at("loop_wrong", before).firstWrong, null);
});

test("a crash stops the climb where the code stopped", () => {
  const end = last("loop_crash");
  assert.equal(end.outcome?.kind, "crash");
  // It raised during the i = 6 iteration, right after writing step 6.
  assert.equal(end.failedStep, 6);
  assert.match(end.caption, /fell on step 6: ValueError: thorns/);
  assert.equal(end.steps[7], null);
  assert.equal(end.steps[6], 13);
});

test("an endless loop shows the knight stuck", () => {
  const end = last("loop_stuck");
  assert.equal(end.outcome?.kind, "stuck");
  assert.match(end.caption, /stuck on step/);
});

test("route scroll: counts are written onto steps as the list fills", () => {
  const end = last("scroll_ok");
  assert.equal(end.mode, "scroll");
  assert.deepEqual(end.steps, route);
  const index = replays.scroll_ok.events.findIndex((_: unknown, i: number) => at("scroll_ok", i).jump?.to === 4);
  assert.deepEqual(at("scroll_ok", index).jump, { to: 4, oneFrom: 3, oneValue: 3, twoFrom: 2, twoValue: 2, sum: 5 });
});

test("recursion: open calls stand on their steps as split knights, and returns merge the counts", () => {
  assert.equal(last("recursion_ok").mode, "recursion");
  // Deepest point of the first dive: calls for 5, 4, 3, 2 are open while step 1 is asked.
  const dive = replays.recursion_ok.events.findIndex((event: { kind: string; vars?: { n?: number } }) => event.kind === "call" && event.vars?.n === 1);
  const deep = at("recursion_ok", dive);
  assert.equal(deep.knight, 1);
  assert.deepEqual(deep.ghosts, [5, 4, 3, 2]);
  assert.equal(deep.calls, 5);
  const merge = replays.recursion_ok.events.findIndex((_: unknown, i: number) => at("recursion_ok", i).jump?.to === 2);
  assert.deepEqual(at("recursion_ok", merge).jump, { to: 2, oneFrom: 1, oneValue: 1, twoFrom: 0, twoValue: 1, sum: 2 });
  const end = last("recursion_ok");
  assert.deepEqual(end.steps.slice(0, 6), [1, 1, 2, 3, 5, 8]);
  assert.equal(end.calls, 15);
});

test("recursion with a bad base case is marked at the ground step that returned the wrong count", () => {
  const end = last("recursion_wrong");
  assert.equal(end.firstWrong, 0);
  assert.equal(end.outcome?.kind, "wrong");
});

test("pouch quest: the knight carries (a, b) and steps up with (b, a + b)", () => {
  const start = at("pouch_ok", 0);
  assert.equal(start.mode, "pouch");
  assert.equal(start.knight, 3);
  assert.deepEqual(start.pouch, { a: 2, b: 3, names: ["a", "b"] });
  const end = last("pouch_ok");
  assert.equal(end.knight, 4);
  assert.deepEqual(end.pouch, { a: 3, b: 5, names: ["a", "b"] });
  assert.equal(end.steps[4], 5);
});

test("pace targets about 20 seconds and big numbers stay short", () => {
  assert.equal(stairsPace(24), 833);
  assert.equal(stairsPace(3000), 25);
  assert.equal(stairsPace(1), 900);
  assert.equal(formatCount(89), "89");
  assert.equal(formatCount(3.2e154), "3.2e154");
});

test("more than 12 steps switches to the route scroll", () => {
  const big = { ...replays.loop_ok, arguments: { n: 20 } };
  assert.equal(buildStairs(big, big.events, 3).view, "scroll");
  assert.equal(last("loop_ok").view, "stairs");
});
