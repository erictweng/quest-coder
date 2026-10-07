import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ReplayCase } from "../../lib/game-types.ts";
import { buildQueueFrames, describeQueue, POUCH_FRAME_LIMIT, queueMode, queuePreview, ROW_LIMIT, visibleRows } from "../../lib/dragon-queue.ts";

/**
 * Real runner timelines (runner/quest_runner.py run_submission, mode "run", replay_test = the case) for the Picky
 * Dragon's boss and mini quests: the reference solutions, a boss that never resets `total`, a `>=` tie, and a 12-chest
 * queue. Regenerate with the recipe in docs/TUTORIAL_ISLAND.md (Marigold's Queue).
 */
const FX = JSON.parse(readFileSync("tests/unit/fixtures/dragon-queue.json", "utf8")) as Record<string, ReplayCase>;
const frames = (name: string) => buildQueueFrames(structuredClone(FX[name]))!;

test("boss, example queue: one frame per pouch and one compare per chest (17 frames)", () => {
  const f = frames("boss");
  assert.equal(f.length, 17);
  assert.deepEqual(f.map((x) => x.kind), ["start", "pouch", "pouch", "pouch", "compare", "pouch", "pouch", "pouch", "compare", "pouch", "pouch", "pouch", "compare", "pouch", "pouch", "compare", "end"]);
  assert.equal(f[2].caption, "Pouch 2: 3 + 2 = 5.");
  assert.match(f[1].caption, /Bertha steps up\. Fresh count: 0 \+ 3 = 3/);
  assert.deepEqual(f.filter((x) => x.kind === "compare").map((x) => x.eye), [0, 0, 2, 2], "her eye moves only on MORE");
  assert.match(f[12].caption, /^9 > 6! New richest\. Marigold's eye slides to Wyn's chest\./);
  assert.match(f[15].caption, /^9 is not MORE than 9… "I'm loyal\."/, "a tie gets its own caption");
  assert.deepEqual(f.at(-1)!.totals, [6, 4, 9, 9]);
  assert.match(f.at(-1)!.caption, /Marigold takes Wyn's chest: 9 coins/);
  assert.ok(f.every((x) => !x.mismatch));
});

test("editor line follows the line that caused each change", () => {
  const f = frames("boss");
  // def(1) richest = 0(2) for chest(3) total = 0(4) for pouch(5) total += pouch(6) if(7) richest = total(8) return(9)
  assert.deepEqual(f.map((x) => x.line), [2, 6, 6, 6, 8, 6, 6, 6, 7, 6, 6, 6, 8, 6, 6, 7, 9]);
});

test("a total that's never reset is drawn carried over, in the code's own numbers, and the caption says so", () => {
  const f = frames("bossNoReset");
  const tom = f.find((x) => x.kind === "pouch" && x.chest === 1)!;
  assert.equal(tom.carried[1], 6);
  assert.equal(tom.total, 7);
  assert.equal(tom.mismatch, true);
  assert.match(tom.caption, /total still says 6 from before: 6 \+ 1 = 7\. Your code never set it back to 0\./);
  assert.deepEqual(f.at(-1)!.totals, [6, 10, 19, 28], "the code's totals, not the true ones");
  assert.match(f.at(-1)!.caption, /You told Marigold 28, but the richest chest holds 9\..*total never went back to 0/);
  const compare = f.filter((x) => x.kind === "compare")[1];
  assert.match(compare.caption, /Your code's total for Old Tom is 10; the pouches hold 4\./);
});

test("a >= tie is drawn as the code did it (her eye moves) and flagged", () => {
  const f = frames("bossTieGe");
  const tie = f.filter((x) => x.kind === "compare")[1];
  assert.equal(tie.eye, 1);
  assert.equal(tie.mismatch, true);
  assert.match(tie.caption, /^Your code moved her eye on a tie: 4 is not MORE than 4\./);
});

test("more than 8 chests: rows fold to the current and richest plus '+N chests'; big queues one frame per chest", () => {
  const f = frames("bossBig");
  assert.ok(72 > POUCH_FRAME_LIMIT);
  assert.deepEqual(f.map((x) => x.kind), ["start", ...Array(12).fill("chest"), "end"]);
  assert.match(f[1].caption, /^Bertha: 6 pouches, total = 24\. 24 > 0! New richest/);
  const at = f[5];
  assert.deepEqual(visibleRows(12, at), { rows: [2, 4], folded: 10 });
  assert.deepEqual(visibleRows(ROW_LIMIT, at).folded, 0);
  assert.deepEqual(visibleRows(12, f[0]), { rows: [0], folded: 11 });
});

test("a recording cut short says so and doesn't compare the half-counted chest", () => {
  const replay = structuredClone(FX.bossBig);
  replay.events = replay.events.slice(0, 60);
  replay.summary = { ...replay.summary, truncated: true };
  replay.passed = false;
  replay.status = "wrong_answer";
  replay.actual = 30;
  const f = buildQueueFrames(replay)!;
  assert.deepEqual(f.map((x) => x.kind), ["start", "chest", "chest", "chest", "end"]);
  assert.match(f.at(-1)!.caption, /too long to film: the replay stops at chest 4 of 12/);
});

test("film length: big queues stay under ~45 s at 1x", () => {
  const replay = structuredClone(FX.bossBig);
  const f = buildQueueFrames(replay)!;
  assert.ok(f.reduce((a, x) => a + x.ms, 0) <= 45_000);
});

test("mini quests reuse the scene: Q2 one row, Q3 the eye over given totals, Q4 rows with no eye", () => {
  const count = frames("count");
  assert.equal(queueMode(FX.count), "count");
  assert.deepEqual(count.map((x) => x.kind), ["start", "pouch", "pouch", "pouch", "end"]);
  assert.equal(count[3].caption, "Pouch 3: 5 + 4 = 9.");
  assert.deepEqual(count.map((x) => x.line), [2, 4, 4, 4, 5]);

  const shiny = frames("shiny");
  assert.equal(queueMode(FX.shiny), "shiny");
  assert.deepEqual(shiny.map((x) => x.kind), ["start", "compare", "compare", "compare", "end"]);
  assert.deepEqual(shiny.map((x) => x.eye), [-1, 0, 1, 1, 1]);
  assert.match(shiny[3].caption, /^8 < 10\. Marigold doesn't even look up/);

  const whole = frames("whole");
  assert.equal(queueMode(FX.whole), "list");
  assert.deepEqual(whole.map((x) => x.kind), ["start", "pouch", "pouch", "store", "pouch", "pouch", "store", "end"]);
  assert.ok(whole.every((x) => x.eye === -1), "no eye in Quest 4");
  assert.match(whole[6].caption, /totals = \[6, 10\]/);
});

test("a pouch of 0 coins still counts (the adding line ran), and sum(chest) counts a chest in one go", () => {
  const zero = frames("countZero");
  assert.deepEqual(zero.map((x) => x.caption).slice(1, 4), ["Pouch 1: 0 + 0 = 0.", "Pouch 2: 0 + 4 = 4.", "Pouch 3: 4 + 0 = 4."]);
  const summed = frames("bossSum");
  assert.deepEqual(summed.map((x) => x.kind), ["start", "pouch", "compare", "pouch", "compare", "pouch", "compare", "pouch", "compare", "end"]);
  assert.equal(summed[1].caption, "Bertha's chest counted in one go: 3 + 2 + 1 = 6.");
  assert.equal(summed[7].caption, "Gus's chest counted in one go: 2 + 7 = 9.", "same total as before (9), still counted");
  assert.ok(summed.every((x) => !x.mismatch));
});

test("Quest 1 keeps the generic replay", () => {
  assert.equal(buildQueueFrames({ ...FX.count, arguments: {} }), null);
});

test("preview before the first Run: the example queue, no answer; aria-label says the caption", () => {
  const pack = JSON.parse(readFileSync("content/public/tutorial-island-picky-dragon.json", "utf8"));
  const example = pack.boss.tests.run.find((c: { id: string }) => c.id === pack.boss.tests.replayCaseId);
  const preview = queuePreview(example.input)!;
  assert.equal(preview.mode, "pick");
  assert.equal(preview.rows.length, 4);
  assert.doesNotMatch(preview.caption, /\b9\b/);
  const f = frames("boss");
  assert.ok(describeQueue(f[9], "pick", null).startsWith(f[9].caption));
  assert.match(describeQueue(f[9], "pick", null), /Chest totals: Bertha 6, Old Tom 4, Wyn 4; 1 not counted yet\. Marigold's eye is on Bertha's chest\./);
});
