import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ReplayCase } from "../../lib/game-types.ts";
import { buildDanceScene, cardWindow, dancePreview, danceMode, describeDance, gridWindow, GRID_REACH, pyText } from "../../lib/wobble-dance.ts";

/**
 * Real runner recordings (runner.quest_runner.run_submission, timelineEventCap 3000) of the Wobblesworth pack:
 * the boss reference on its replay case, "only x checked" on a failed Submit (replays RRDDLLU), "returns True the
 * moment he touches the doormat" (passes UURDDLLR by luck), only-x on a 20,000-letter hidden-style card (truncated),
 * and quests 1-4 incl. a counts-every-letter Q2 and a left-goes-right Q3.
 */
const runs = JSON.parse(readFileSync(new URL("./fixtures/wobble-dance-card.json", import.meta.url), "utf8")) as Record<string, { status: string; replay: ReplayCase }>;
const scene = (key: string) => {
  const built = buildDanceScene(runs[key].replay);
  assert.ok(built, key);
  return built;
};

test("the boss walk: one frame per letter from the code's own x / y, the doormat passed mid-card, home at the end", () => {
  const { mode, card, frames } = scene("boss-reference");
  assert.equal(mode, "walk");
  assert.equal(card, "UURDDLLR");
  assert.deepEqual(frames.map((f) => f.kind), ["start", ...Array(8).fill("step"), "end"]);
  assert.deepEqual(frames.at(-1)!.path, [[0, 0], [0, 1], [0, 2], [1, 2], [1, 1], [1, 0], [0, 0], [-1, 0], [0, 0]]);
  // The editor line is the one that moved him (y = y + 1 on line 5, x = x + 1 on 9, x = x - 1 on 11), not the loop header.
  assert.deepEqual(frames.slice(1, 9).map((f) => f.line), [5, 5, 9, 7, 7, 11, 11, 9]);
  assert.match(frames[6].caption, /^L: on his doormat! But the card isn't finished: 2 more steps/);
  assert.match(frames[1].caption, /^U: one step up\. He hiccups\. Now at \(0, 1\)\.$/);
  const end = frames.at(-1)!;
  assert.equal(end.caption, "Card finished on his own doormat, (0, 0). return True.");
  assert.equal(end.good, true);
  assert.equal(end.turnips, false);
  assert.equal(end.line, 12, "the return line");
  assert.ok(describeDance({ mode, card }, end).startsWith(end.caption), "aria-label says the caption first");
});

test("a failed Submit replays its failed case drawn as the code walked it: only x checked, he ends in the turnips", () => {
  const run = runs["boss-only-x-submit"];
  assert.equal(run.replay.caseId, "home-turnips");
  const { frames } = scene("boss-only-x-submit");
  const end = frames.at(-1)!;
  assert.deepEqual(end.path!.at(-1), [0, -1]);
  assert.equal(end.turnips, true);
  assert.equal(end.off, true);
  assert.equal(end.caption, "Card finished at (0, -1), in the turnips. Your code said True: it only checked x == 0, but y is -1.");
  assert.ok(frames.slice(1, -1).every((f) => !f.off), "every step itself was right");
});

test("returning the moment he touches the doormat: flagged even though the Run passed (right only by luck)", () => {
  assert.equal(runs["boss-early-home"].replay.passed, true);
  const { frames } = scene("boss-early-home");
  const end = frames.at(-1)!;
  assert.equal(end.early, true);
  assert.equal(end.done, 6);
  assert.equal(end.off, true);
  assert.equal(end.good, false);
  assert.match(end.caption, /^Your code said True after step 6, with "LR" still on the card\. Right only by luck/);
  assert.equal(frames.length, 8, "start + six steps + end: the unread LR never gets a frame");
});

test("a 20,000-letter card: the recording stops early, the middle folds into skip frames, card and grid fold too", () => {
  const { frames, truncated, card } = scene("boss-long-only-x");
  assert.equal(card.length, 20_000);
  assert.equal(truncated, true);
  assert.ok(frames.length <= 40, `${frames.length} frames`);
  assert.ok(frames.some((f) => f.kind === "skip"));
  const end = frames.at(-1)!;
  assert.equal(end.turnips, false, "not the final tile: the card isn't finished in the recording");
  assert.match(end.caption, /^The card is 20,000 steps long; the replay follows the first [\d,]+\. Your code said True, but the answer is False\.$/);
  const skip = frames.find((f) => f.kind === "skip")!;
  assert.match(skip.caption, /^Steps 13–\d+: \d+ more steps of wobbling\. Now at/);
  const win = cardWindow(card.length, skip.k);
  assert.ok(win.to - win.from + 1 <= 12 && win.before > 0 && win.after > 0, "card folds around the current step");
});

test("the grid caps at 13 × 13 around him with edge flags, and keeps the doormat when it fits", () => {
  const small = gridWindow([[0, 0], [1, 2]], [1, 2]);
  assert.deepEqual([small.x0, small.x1, small.y0, small.y1], [-2, 2, -2, 2]);
  const far = gridWindow([[-1000, 1000], [-999, 1000]], [-999, 1000]);
  assert.equal(far.x1 - far.x0, 2 * GRID_REACH);
  assert.equal(far.y1 - far.y0, 2 * GRID_REACH);
  assert.ok(far.x0 <= -999 && far.x1 >= -999 && far.y0 <= 1000 && far.y1 >= 1000, "he is always on the map");
  assert.equal(far.cut.right, true, "the doormat side is cut");
  assert.equal(far.cut.down, true);
  const wide = gridWindow(Array.from({ length: 20 }, (_, i) => [i, 0] as [number, number]), [19, 0]);
  assert.deepEqual([wide.x0, wide.x1], [7, 19], "slides toward the walked side");
  assert.equal(wide.cut.left, true);
});

test("Q1 / Q2 count on the card only: counted letters lit, a wrong count drawn as counted and named", () => {
  const q1 = scene("q1-reference");
  assert.equal(q1.mode, "count");
  assert.deepEqual(q1.frames.at(-1)!.counted, [0, 1, 2, 3]);
  assert.equal(q1.frames.at(-1)!.caption, "Card read: 4 steps. return 4.");
  const q2 = scene("q2-reference");
  assert.equal(q2.letter, "L");
  assert.deepEqual(q2.frames.at(-1)!.counted, [0, 2, 3]);
  assert.equal(q2.frames[1].caption, "L: an L! count = 1.");
  assert.equal(q2.frames[2].caption, "U: not an L. count stays 1.");
  assert.equal(q2.frames[1].line, 5, "count = count + 1");
  const wrong = scene("q2-counts-all");
  assert.deepEqual(wrong.frames.at(-1)!.counted, [0, 1, 2, 3, 4]);
  assert.equal(wrong.frames[2].caption, "U isn't an L, but your code counted it: count = 2.");
  assert.equal(wrong.frames[2].off, true);
  assert.equal(wrong.frames.at(-1)!.caption, "Your code said 5, but the card has 3 L's.");
});

test("Q3 one step from the given tile; a wrong step is drawn where the code put him", () => {
  const right = scene("q3-reference");
  assert.equal(right.mode, "one");
  assert.deepEqual(right.frames.map((f) => f.kind), ["start", "step", "end"]);
  assert.deepEqual(right.frames[0].path, [[2, 1]]);
  assert.deepEqual(right.frames.at(-1)!.path!.at(-1), [1, 1]);
  assert.equal(right.frames[1].line, 9);
  assert.equal(right.frames.at(-1)!.turnips, true, "any final tile that isn't home");
  const wrong = scene("q3-left-goes-right");
  assert.deepEqual(wrong.frames[1].path!.at(-1), [3, 1]);
  assert.equal(wrong.frames[1].caption, "L: your code took him to (3, 1), but one step left from (2, 1) is (1, 1).");
  assert.equal(wrong.frames.at(-1)!.caption, "Your code returned (3, 1), but the card ends at (1, 1).");
});

test("Q4 the whole walk ends on the returned tile", () => {
  const { frames, mode } = scene("q4-reference");
  assert.equal(mode, "walk");
  const end = frames.at(-1)!;
  assert.deepEqual(end.path!.at(-1), [0, 1]);
  assert.equal(end.caption, "He ends at (0, 1), in the turnip patch. return (0, 1).");
});

test("x / y under other names: no walk is invented", () => {
  const replay = structuredClone(runs["boss-reference"].replay);
  for (const e of replay.events) if (e.vars) { delete e.vars.x; delete e.vars.y; }
  const built = buildDanceScene(replay)!;
  assert.ok(built.frames.every((f) => f.path === null));
  assert.match(built.frames.at(-1)!.caption, /Name his position x and y/);
});

test("a right answer that never walks (moves.count / len): no invented steps, no 'only by luck'", () => {
  const boss = scene("boss-counting");
  assert.deepEqual(boss.frames.map((f) => f.kind), ["start", "end"]);
  assert.equal(boss.frames[1].early, false);
  assert.equal(boss.frames[1].good, true);
  assert.equal(boss.frames[1].caption, "Your code said True without walking the card step by step, so there's no walk to draw.");
  const q1 = scene("q1-len");
  assert.equal(q1.frames.at(-1)!.early, false);
  assert.match(q1.frames.at(-1)!.caption, /^Your code said 4 without reading the card letter by letter/);
});

test("preview shows the example card and start tile, never the answer; other quests keep the generic replay", () => {
  const boss = dancePreview({ moves: "UURDDLLR" })!;
  assert.equal(boss.mode, "walk");
  assert.deepEqual(boss.start, [0, 0]);
  assert.doesNotMatch(boss.caption, /True|False/);
  const q3 = dancePreview({ x: 2, y: 1, step: "L" })!;
  assert.deepEqual(q3.start, [2, 1]);
  assert.doesNotMatch(q3.caption, /\(1, 1\)/);
  assert.match(dancePreview({ card: "LULLR", letter: "L" })!.caption, /count the L's/);
  assert.equal(danceMode({ nums: [1, 2] }), null);
  assert.equal(pyText([1, 1]), "(1, 1)");
  assert.equal(pyText(false), "False");
});
