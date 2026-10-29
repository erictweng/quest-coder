import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STEP_IDLE, playLabel, stepReduce } from "../../lib/playground/steps.ts";
import { TWO_SUM_DEFAULT, randomTwoSum, twoSumAnswer, twoSumCheck, twoSumFrames, twoSumReduce, twoSumVerdict } from "../../lib/playground/two-sum.ts";
import { ISLANDS_DEFAULT, ISLANDS_EXAMPLE_1, ISLANDS_EXAMPLE_2, countIslands, islandsFrameCount, islandsReduce, islandsScan, islandsView, parseGrid } from "../../lib/playground/islands.ts";
import { STAIRS_DEFAULT, STAIRS_MAX_N, countWays, hopPoint, stairPaths, stairsReduce, toastText } from "../../lib/playground/stairs.ts";

type RunCase = { id: string; input: Record<string, unknown>; expected: unknown };
const runCases = (file: string): RunCase[] => JSON.parse(readFileSync(file, "utf8")).boss.tests.run;

test("Two Sum oracle matches every public Run case of boss-pennywhistle-1", () => {
  const pack = JSON.parse(readFileSync("content/public/hashbury-pennywhistle.json", "utf8"));
  assert.equal(pack.boss.id, "boss-pennywhistle-1");
  const cases = runCases("content/public/hashbury-pennywhistle.json");
  assert.ok(cases.length >= 3);
  for (const c of cases) {
    const { nums, target } = c.input as { nums: number[]; target: number };
    assert.deepEqual(twoSumAnswer(nums, target), c.expected, c.id);
    assert.equal(twoSumCheck(nums, target).kind, "ok", `${c.id} is a valid LeetCode input`);
  }
});

test("Two Sum LeetCode examples and constraint warnings", () => {
  assert.deepEqual(twoSumAnswer([2, 7, 11, 15], 9), [0, 1]);
  assert.deepEqual(twoSumAnswer([3, 2, 4], 6), [1, 2]);
  assert.deepEqual(twoSumAnswer([3, 3], 6), [0, 1]);
  // The same element is never used twice: [3,2,4] target 6 is not [0,0].
  assert.deepEqual(twoSumCheck([3, 2, 4], 6), { kind: "ok", pair: [1, 2] });
  assert.deepEqual(twoSumCheck([1, 2], 10), { kind: "none" });
  assert.deepEqual(twoSumCheck([1, 5, 2, 4], 6), { kind: "many", pairs: [[0, 1], [2, 3]] });
  assert.equal(twoSumAnswer([1, 2], 10), null);
});

test("Two Sum frames try pairs in order and stop at the hit", () => {
  const frames = twoSumFrames([2, 7, 11, 15], 26);
  assert.deepEqual(frames.map((f) => ("none" in f ? "none" : `${f.i},${f.j}`)), ["0,1", "0,2", "0,3", "1,2", "1,3", "2,3"]);
  assert.ok(!("none" in frames[5]) && frames[5].hit);
  const miss = twoSumFrames([1, 2, 3], 100);
  assert.equal(miss.length, 4);
  assert.ok("none" in miss[3]);
});

test("Two Sum picks and verdicts: any order, never the same element twice", () => {
  let s = twoSumReduce(TWO_SUM_DEFAULT, { type: "pick", index: 1 });
  s = twoSumReduce(s, { type: "pick", index: 0 });
  assert.deepEqual(s.picks, [1, 0]);
  assert.equal(twoSumVerdict(s.nums, s.target, s.picks), true);
  assert.deepEqual(twoSumReduce(s, { type: "pick", index: 0 }).picks, [1], "tapping a picked tag drops it");
  assert.deepEqual(twoSumReduce(s, { type: "pick", index: 3 }).picks, [0, 3], "a third pick replaces the oldest");
  assert.equal(twoSumVerdict(s.nums, s.target, [2, 3]), false);
  assert.equal(twoSumVerdict(s.nums, s.target, [2]), null);
});

test("editing the Two Sum input covers the flap and rewinds the player", () => {
  let s = twoSumReduce(TWO_SUM_DEFAULT, { type: "reveal" });
  s = twoSumReduce(s, { type: "step-next" });
  s = twoSumReduce(s, { type: "pick", index: 2 });
  assert.equal(s.revealed, false, "a new prediction covers the answer");
  s = twoSumReduce(s, { type: "reveal" });
  const edited = twoSumReduce(s, { type: "set-num", index: 0, value: 4 });
  assert.equal(edited.revealed, false);
  assert.equal(edited.step, -1);
  assert.deepEqual(edited.picks, []);
  assert.deepEqual(edited.nums, [4, 7, 11, 15]);
  assert.equal(twoSumReduce(edited, { type: "set-target", value: 11 }).target, 11);
  assert.equal(twoSumReduce(TWO_SUM_DEFAULT, { type: "set-num", index: 0, value: 2 }), TWO_SUM_DEFAULT, "unchanged edits keep state");
  assert.equal(twoSumReduce(twoSumReduce(TWO_SUM_DEFAULT, { type: "remove" }), { type: "remove" }).nums.length, 2, "never fewer than 2 numbers");
});

test("random Two Sum inputs always have exactly one valid pair", () => {
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < 200; k++) {
    const { nums, target } = randomTwoSum(rng);
    assert.equal(twoSumCheck(nums, target).kind, "ok");
  }
});

test("Islands oracle: LeetCode examples give 1 and 3; diagonal land stays separate", () => {
  assert.equal(countIslands(parseGrid(ISLANDS_EXAMPLE_1)), 1);
  assert.equal(countIslands(parseGrid(ISLANDS_EXAMPLE_2)), 3);
  assert.equal(countIslands(parseGrid([["1", "1", "0"], ["0", "1", "0"]])), 1, "string-array rows parse too");
  assert.equal(countIslands(parseGrid(["10", "01"])), 2, "corner-touching land is two islands");
  assert.equal(countIslands(parseGrid(["000"])), 0);
});

test("Islands scan floods by BFS distance and the view grows one island per frame", () => {
  const grid = parseGrid(ISLANDS_EXAMPLE_2);
  const islands = islandsScan(grid);
  assert.deepEqual(islands.map((i) => i.start), [[0, 0], [2, 2], [3, 3]]);
  assert.deepEqual(islands[0].cells.map((c) => c[2]), [0, 1, 1, 2]);
  assert.equal(islandsFrameCount(grid), 4);
  const first = islandsView(grid, 0, false);
  assert.equal(first.current, 0);
  assert.deepEqual(first.owner[1][1], { island: 0, dist: 2 });
  assert.equal(first.owner[2][2], null);
  const done = islandsView(grid, 3, false);
  assert.equal(done.current, null);
  assert.deepEqual(done.owner[3][4], { island: 2, dist: 1 });
  assert.equal(islandsView(grid, -1, false).owner[0][0], null, "idle map is uncoloured");
  assert.ok(islandsView(grid, -1, true).owner[0][0], "revealing colours every island");
});

test("Islands edits: toggle, resize within 1..8, guesses are digits", () => {
  let s = islandsReduce(ISLANDS_DEFAULT, { type: "reveal" });
  s = islandsReduce(s, { type: "toggle", row: 3, col: 4 });
  assert.equal(s.grid[3][4], 1);
  assert.equal(s.revealed, false);
  assert.equal(countIslands(s.grid), 2);
  assert.equal(ISLANDS_DEFAULT.grid[3][4], 0, "the default grid is never mutated");
  s = islandsReduce(s, { type: "cols", delta: 1 });
  assert.equal(s.grid[0].length, 6);
  s = islandsReduce(s, { type: "rows", delta: -1 });
  assert.equal(s.grid.length, 3);
  let tiny = islandsReduce(ISLANDS_DEFAULT, { type: "flood-all" });
  assert.equal(countIslands(tiny.grid), 0);
  for (let k = 0; k < 10; k++) tiny = islandsReduce(tiny, { type: "rows", delta: -1 });
  assert.equal(tiny.grid.length, 1);
  assert.equal(islandsReduce(ISLANDS_DEFAULT, { type: "guess", value: "3x" }).guess, "3");
});

test("Stairs oracle matches every public Run case of boss-old-bramblehorn", () => {
  const pack = JSON.parse(readFileSync("content/public/forest-of-patience-climbing-stairs.json", "utf8"));
  assert.equal(pack.boss.id, "boss-old-bramblehorn");
  for (const c of runCases("content/public/forest-of-patience-climbing-stairs.json")) assert.equal(countWays((c.input as { n: number }).n), c.expected, c.id);
  assert.deepEqual(stairPaths(2), [[1, 1], [2]]);
  assert.deepEqual(stairPaths(3), [[1, 1, 1], [1, 2], [2, 1]]);
  assert.equal(countWays(STAIRS_MAX_N), 34);
});

test("Stairs starts on LeetCode Example 2 (n = 3, three ways)", () => {
  assert.equal(STAIRS_DEFAULT.n, 3);
  assert.equal(countWays(STAIRS_DEFAULT.n), 3);
});

test("Stairs hand climb: new way, already found, too far, n capped at 8", () => {
  let s = stairsReduce(STAIRS_DEFAULT, { type: "set-n", n: 3 });
  s = stairsReduce(s, { type: "land", hop: 1 });
  s = stairsReduce(s, { type: "land", hop: 2 });
  assert.equal(s.toast.kind, "new");
  assert.equal(toastText(s.toast), "🚩 New way found: 1 + 2");
  assert.deepEqual(s.found, [[1, 2]]);
  s = stairsReduce(s, { type: "climb-reset" });
  s = stairsReduce(s, { type: "land", hop: 2 });
  assert.equal(s.toast.kind, "none");
  s = stairsReduce(s, { type: "hop-blocked", hop: 2 });
  assert.match(toastText(s.toast), /Too far: the top is step 3/);
  assert.equal(s.pos, 2, "a blocked hop does not move the climber");
  s = stairsReduce(s, { type: "land", hop: 1 });
  assert.equal(s.toast.kind, "new");
  s = stairsReduce(stairsReduce(s, { type: "climb-reset" }), { type: "land", hop: 1 });
  s = stairsReduce(s, { type: "land", hop: 2 });
  assert.equal(s.toast.kind, "again");
  assert.equal(s.fresh, 0);
  assert.equal(s.found.length, 2);
  assert.equal(stairsReduce(s, { type: "set-n", n: 40 }).n, STAIRS_MAX_N);
  assert.equal(stairsReduce(s, { type: "set-n", n: 5 }).found.length, 0, "changing n clears the hand climb");
});

test("hop arc rises then falls faster toward the landing", () => {
  const from: [number, number] = [0, 100];
  const to: [number, number] = [100, 80];
  assert.deepEqual(hopPoint(from, to, 20, 0), from);
  assert.deepEqual(hopPoint(from, to, 20, 1), to);
  const ys = [0, 0.25, 0.5, 0.75, 1].map((t) => hopPoint(from, to, 20, t)[1]);
  assert.ok(ys[2] < ys[0] && ys[2] < ys[4], "the middle of the hop is above both treads");
  assert.ok(Math.abs(ys[4] - ys[3]) > Math.abs(ys[2] - ys[1]), "falling speeds up");
});

test("step player: play shows a frame at once, stops on the last, back/next pause", () => {
  let s = stepReduce(STEP_IDLE, { type: "step-play" }, 3);
  assert.deepEqual(s, { step: 0, playing: true });
  assert.equal(playLabel(s, 3), "Pause");
  s = stepReduce(s, { type: "step-tick" }, 3);
  s = stepReduce(s, { type: "step-tick" }, 3);
  assert.deepEqual(s, { step: 2, playing: false });
  assert.equal(playLabel(s, 3), "Replay");
  assert.deepEqual(stepReduce(s, { type: "step-play" }, 3), { step: 0, playing: true }, "replay starts over");
  assert.deepEqual(stepReduce(s, { type: "step-back" }, 3), { step: 1, playing: false });
  assert.equal(playLabel({ step: 1, playing: false }, 3), "Resume");
  assert.deepEqual(stepReduce({ step: 0, playing: true }, { type: "step-next" }, 3), { step: 1, playing: false });
  assert.deepEqual(stepReduce(s, { type: "step-reset" }, 3), STEP_IDLE);
  assert.deepEqual(stepReduce(STEP_IDLE, { type: "step-play" }, 1), { step: 0, playing: false }, "a single frame shows and stops");
});
