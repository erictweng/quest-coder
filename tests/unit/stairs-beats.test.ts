import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BEATS, SLOW_BEAT_MS, buildCallTree, buildStairsFrames, framesDuration, splitPairAssignment } from "../../lib/stairs-beats.ts";
import { buildStairs, detectPairNames } from "../../lib/stairs-replay.ts";

// Real timelines recorded by runner/quest_runner.py.
const replays = JSON.parse(readFileSync("tests/unit/fixtures/stairs-replays.json", "utf8"));
const frames = (name: string) => buildStairsFrames(replays[name], replays[name].events);

test("each loop step plays as Add → Slide → Forget → Store, pointing at the assignment line", () => {
  const plan = frames("loop_ok");
  const beats = plan.filter((frame) => frame.beat);
  assert.equal(beats.length, 9 * 4, "n = 10: steps 2..10 are computed");
  assert.deepEqual(beats.slice(0, 4).map((frame) => frame.beat), [...BEATS]);
  // All four beats of a step show the same event, and highlight the line that ran `a, b = b, a + b`.
  const first = beats.slice(0, 4);
  assert.equal(new Set(first.map((frame) => frame.event)).size, 1);
  assert.equal(first[0].line, 5);
  assert.equal(replays.loop_ok.events[first[0].event - 1].line, 5);
});

test("the first two loop steps are slow, later ones faster, and the whole replay lasts about 40 s", () => {
  const plan = frames("loop_ok");
  const beats = plan.filter((frame) => frame.beat);
  assert.ok(beats.slice(0, 8).every((frame) => frame.ms === SLOW_BEAT_MS));
  assert.ok(beats.slice(8).every((frame) => frame.ms < SLOW_BEAT_MS));
  const total = framesDuration(plan);
  assert.ok(total > 36_000 && total < 44_000, `total ${total}`);
});

test("recursion and big inputs keep one frame per event, paced to about 40 s", () => {
  for (const name of ["recursion_ok", "scroll_ok"]) {
    const plan = frames(name);
    assert.equal(plan.length, replays[name].events.length);
    assert.ok(plan.every((frame) => frame.beat === null));
    assert.ok(Math.abs(framesDuration(plan) - 40_000) < 2_000, name);
  }
  // A loop that never finishes doesn't become an endless slow-motion film.
  assert.ok(framesDuration(frames("loop_stuck")) < 60_000);
});

test("the pouch uses the player's own variable names", () => {
  const events = replays.loop_ok.events.map((event: { vars?: Record<string, unknown> }) => ({
    ...event,
    vars: event.vars && Object.fromEntries(Object.entries(event.vars).map(([name, value]) => [name === "a" ? "prev" : name === "b" ? "curr" : name, value]))
  }));
  assert.deepEqual(detectPairNames(events, { n: 10 }), ["prev", "curr"]);
  const renamed = { ...replays.loop_ok, events };
  const end = buildStairs(renamed, events, events.length - 1);
  assert.equal(end.mode, "loop");
  assert.deepEqual(end.pouch?.names, ["prev", "curr"]);
});

test("a loop step reports exactly which variables changed since the previous step", () => {
  const events = replays.loop_ok.events;
  const index = events.findIndex((_: unknown, i: number) => buildStairs(replays.loop_ok, events, i).jump?.to === 6);
  const changes = buildStairs(replays.loop_ok, events, index).changes!;
  const changed = changes.filter((row) => !row.same).map((row) => [row.name, row.from, row.to]);
  assert.deepEqual(changed, [["a", 5, 8], ["b", 8, 13], ["i", 5, 6]]);
  assert.deepEqual(changes.filter((row) => row.same).map((row) => row.name), ["n"]);
});

test("splits `x, y = p, q` into the parts each beat lights up", () => {
  assert.deepEqual(splitPairAssignment("        a, b = b, a + b"), { indent: "        ", left: ["a", "b"], right: ["b", "a + b"] });
  assert.equal(splitPairAssignment("    return b"), null);
});

test("call tree: every call is named, splits are captioned, answers climb back to the caller", () => {
  const events = replays.recursion_ok.events;
  const full = buildCallTree(events, events.length - 1)!;
  assert.equal(full.total, 15);
  assert.equal(full.nodes[0].label, "count_routes(5)");
  assert.equal(full.nodes[0].value, 8);
  assert.deepEqual(full.nodes[0].childValues, [5, 3]);
  assert.ok(full.nodes.every((node) => node.status === "done"));
  // The second count_routes(3) is repeated work.
  const threes = full.nodes.filter((node) => node.label === "count_routes(3)");
  assert.deepEqual(threes.map((node) => node.seenBefore), [0, 1]);
  // Layout: a parent sits over its children; the first child is the n-1 call.
  const root = full.nodes[0];
  const kids = full.nodes.filter((node) => node.parent === root.id);
  assert.deepEqual(kids.map((node) => [node.label, node.side]), [["count_routes(4)", 0], ["count_routes(3)", 1]]);
  assert.equal(root.x, (kids[0].x + kids[1].x) / 2);

  // The moment count_routes(4) is called: the root splits.
  const callFour = events.findIndex((event: { kind: string; vars?: { n?: number } }) => event.kind === "call" && event.vars?.n === 4);
  const split = buildCallTree(events, callFour)!;
  assert.equal(split.caption, "count_routes(5) splits: it asks count_routes(4) first, then count_routes(3).");
  assert.deepEqual(split.nodes.map((node) => [node.label, node.status]), [["count_routes(5)", "waiting"], ["count_routes(4)", "running"]]);

  // The moment count_routes(4) returns: 3 + 2 = 5 travels up to count_routes(5).
  const four = buildCallTree(events, events.length - 1)!.nodes.find((node) => node.label === "count_routes(4)")!;
  let returnFour = -1;
  for (let i = 0; i < events.length; i += 1) {
    const tree = buildCallTree(events, i)!;
    if (tree.returning?.from === four.id) { returnFour = i; break; }
  }
  const back = buildCallTree(events, returnFour)!;
  assert.deepEqual(back.returning, { from: four.id, to: 0, value: 5 });
  assert.equal(back.caption, "count_routes(4) returns 3 + 2 = 5 → back up to count_routes(5).");
});

test("a wrong base case shows up in the call tree values, not hidden by recomputed answers", () => {
  const events = replays.recursion_wrong.events;
  const tree = buildCallTree(events, events.length - 1)!;
  assert.equal(tree.nodes[0].value, 5);
  const base = tree.nodes.find((node) => node.label === "count_routes(0)");
  assert.equal(base?.value, 0);
});
