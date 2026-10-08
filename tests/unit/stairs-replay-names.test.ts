import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BEATS, buildCallTree, buildStairsFrames } from "../../lib/stairs-beats.ts";
import { MAX_CHANGE_CHIPS, NO_PAIR_NOTE, buildStairs, detectMode, detectPairNames, loopHeaderVisits } from "../../lib/stairs-replay.ts";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types.ts";

// Real Forest boss replays (n = 10) recorded by runner/quest_runner.py through run_public, the browser's entry, after
// the runner started recording every whole-number local (tests/unit/fixtures/stairs-replay-names.json; each entry
// keeps the `source` that produced it).
const replays: Record<string, ReplayCase & { source: string }> = JSON.parse(readFileSync("tests/unit/fixtures/stairs-replay-names.json", "utf8"));
const route = [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
const end = (name: string) => buildStairs(replays[name], replays[name].events, replays[name].events.length - 1);
const at = (name: string, cursor: number) => buildStairs(replays[name], replays[name].events, cursor);
const jumpTo = (name: string, step: number) => replays[name].events.findIndex((_, i) => at(name, i).jump?.to === step);

const LOOP_STYLES: Array<[string, [string, string]]> = [
  ["prev2_prev1", ["prev2", "prev1"]],
  ["one_two", ["one", "two"]],
  ["x_y", ["x", "y"]],
  ["older_newer_temp", ["older", "newer"]],
  ["while_back_front", ["back", "front"]],
  ["zero_one_start", ["lag", "lead"]]
];

test("the loop pair is found by behaviour, whatever the player named it", () => {
  for (const [name, pair] of LOOP_STYLES) {
    const replay = replays[name];
    assert.deepEqual(detectPairNames(replay.events, replay.arguments as Record<string, unknown>), pair, name);
    assert.equal(detectMode(replay.events, replay.arguments as Record<string, unknown>), "loop", name);
  }
});

test("every naming style climbs the same staircase: one stair per pass, the true counts, the summit", () => {
  for (const [name, pair] of LOOP_STYLES) {
    const model = end(name);
    assert.deepEqual(model.steps, route, name);
    assert.equal(model.knight, 10, name);
    assert.equal(model.firstWrong, null, name);
    assert.equal(model.outcome?.kind, "passed", name);
    assert.deepEqual(model.pouch?.names, pair, name);
    assert.equal(model.note, null, name);
    // Step 6 is built from the 1-hop (step 5: 8) and the 2-jump (step 4: 5), in every style.
    assert.deepEqual(at(name, jumpTo(name, 6)).jump, { to: 6, oneFrom: 5, oneValue: 8, twoFrom: 4, twoValue: 5, sum: 13 }, name);
    // n = 10 computes steps 2..10 (the 0, 1 start computes step 1 too; only drawn stairs get beats): 9 × 4 beats.
    assert.equal(buildStairsFrames(replays[name], replays[name].events).filter((frame) => frame.beat).length, 9 * BEATS.length, name);
  }
});

test("a temp-variable pass (current = p1 + p2; p2 = p1; p1 = current) is one stair, not two", () => {
  const replay = replays.prev2_prev1;
  // Two pair changes per pass in the recording, but exactly one stair each pass.
  let changes = 0;
  let last: string | null = null;
  for (const event of replay.events) {
    const v = event.vars ?? {};
    if (typeof v.prev2 !== "number" || typeof v.prev1 !== "number") continue;
    const key = `${v.prev2},${v.prev1}`;
    if (last !== null && key !== last) changes += 1;
    last = key;
  }
  assert.equal(changes, 17, "2 statements per pass move the pair (the first pass's prev2 = prev1 copies 1 onto 1)");
  const beats = buildStairsFrames(replay, replay.events).filter((frame) => frame.beat);
  assert.equal(beats.length, 9 * 4);
  // Beats point at the statement that finished the pass.
  assert.equal(replay.source.split("\n")[beats[0].line! - 1].trim(), "prev1 = current");
  // The store chips name the player's variables, pair first.
  const chips = at("prev2_prev1", jumpTo("prev2_prev1", 6)).changes!;
  assert.deepEqual(chips.slice(0, 2).map((row) => [row.name, row.from, row.to]), [["prev2", 5, 8], ["prev1", 8, 13]]);
});

test("a wrong prev2/prev1 loop is still marked on the step where it went wrong", () => {
  const model = end("prev2_prev1_wrong");
  assert.equal(model.mode, "loop");
  assert.equal(model.firstWrong, 6);
  assert.equal(model.steps[6], 14);
  assert.deepEqual(model.outcome, { kind: "wrong", actual: 94, expected: 89 });
});

test("no pair to follow: plain note, no invented pouch", () => {
  const replay = replays.no_pair_table;
  assert.equal(detectPairNames(replay.events, replay.arguments as Record<string, unknown>), null);
  const model = end("no_pair_table");
  assert.equal(model.mode, "unknown");
  assert.equal(model.pouch, null);
  assert.equal(model.note, NO_PAIR_NOTE);
  assert.ok(model.steps.every((value) => value === null));
  // A run without any loop gets no note (nothing went unexplained).
  const straight: TimelineEvent[] = [
    { i: 0, t: 0, kind: "call", line: 2, fn: "climbStairs", vars: { n: 1 } },
    { i: 1, t: 1, kind: "line", line: 3, vars: { n: 1 } },
    { i: 2, t: 2, kind: "line", line: 4, vars: { n: 1, z: 1 } }
  ];
  assert.equal(loopHeaderVisits(straight), null);
  assert.equal(buildStairs({ ...replay, arguments: { n: 1 }, events: straight }, straight, 2).note, null);
});

test("recursion is found by behaviour too: go(k) calling go names each call by its own argument", () => {
  const replay = replays.memo_helper_go;
  assert.equal(detectMode(replay.events, replay.arguments as Record<string, unknown>), "recursion");
  assert.deepEqual(end("memo_helper_go").steps, route);
  const tree = buildCallTree(replay.events, replay.events.length - 1)!;
  assert.deepEqual(tree.nodes.slice(0, 3).map((node) => node.label), ["climbStairs(10)", "go(10)", "go(9)"]);
  // The memo dict the helper can see is not part of a call's name.
  assert.ok(tree.nodes.every((node) => !node.label.includes("{")));
});

test("many extra counters (even ones stepping in lockstep) neither steal the pair nor clutter the store chips", () => {
  const base = replays.one_two;
  const events: TimelineEvent[] = base.events.map((event, index) => ({
    ...event,
    vars: event.vars && { ...event.vars, ...Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`extra${k}`, index + k])) }
  }));
  const replay = { ...base, events };
  assert.deepEqual(detectPairNames(events, base.arguments as Record<string, unknown>), ["one", "two"]);
  const index = events.findIndex((_, i) => buildStairs(replay, events, i).jump?.to === 6);
  const chips = buildStairs(replay, events, index).changes!;
  assert.ok(chips.length <= MAX_CHANGE_CHIPS, `${chips.length} chips`);
  assert.deepEqual(chips.slice(0, 2).map((row) => row.name), ["one", "two"]);
});
