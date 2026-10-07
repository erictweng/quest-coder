import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types.ts";
import { MAX_FRAMES, buildCauldronFrames, cauldronKind, cauldronPreview, describeFrame } from "../../lib/goblin-cauldron.ts";

// Real runner recordings (runner/quest_runner.py run_submission, mode="run", replay_test=case) of the boss and its quests.
const REC = JSON.parse(readFileSync("tests/unit/fixtures/goblin-cauldron.json", "utf8")) as Record<string, ReplayCase>;
const frames = (name: string) => {
  const built = buildCauldronFrames(REC[name]);
  assert.ok(built, name);
  return built;
};

test("the boss replay: one frame per digit, a pour per round, history 9875 → 29 → 11 → 2, the lucky digit in gold", () => {
  const f = frames("reference");
  assert.deepEqual(f.map((x) => x.kind), ["start", "digit", "digit", "digit", "digit", "pour", "digit", "digit", "pour", "digit", "digit", "pour", "end"]);
  assert.equal(f[1].caption, "Peek: 5 into the stew (total 5). Snip! 9875 → 987.");
  assert.equal(f[1].snipped, "5");
  assert.equal(f[1].value, 987);
  assert.equal(f[1].line, 6, "the editor follows the snip line, the change that ran last");
  assert.deepEqual(f[4].chips?.map((c) => c.value), [9, 8, 7, 5], "stew chips newest first");
  assert.equal(f[4].chips?.[0].fresh, true);
  assert.equal(f[5].caption, "Pour the stew back in: num = 29. Still 2 digits. Again!");
  assert.equal(f[5].line, 7);
  assert.equal(f[6].round, 2);
  assert.deepEqual(f[6].chips?.map((c) => c.value), [9], "a fresh stew each round");
  const end = f.at(-1)!;
  assert.deepEqual(end.history, [9875, 29, 11, 2]);
  assert.equal(end.value, 2);
  assert.equal(end.outcome, "lucky");
  assert.equal(end.line, 8);
  assert.ok(f.every((x) => !x.off), "a correct run is never flagged");
});

test("if instead of while: 29 stays in an ember outline and the caption says the spell stopped after one round", () => {
  const f = frames("wrong-if");
  const end = f.at(-1)!;
  assert.equal(end.kind, "end");
  assert.equal(end.value, 29);
  assert.equal(end.outcome, "bad");
  assert.equal(end.off, true);
  assert.equal(end.caption, "Your code returned 29: still 2 digits. The spell stopped after one round (9875 → 29); it has to go again while num >= 10.");
  assert.deepEqual(end.history, [9875, 29]);
});

test("Grizzle's secret one-liner: no loop recorded, only a start and an end frame", () => {
  const f = frames("secret");
  assert.deepEqual(f.map((x) => x.kind), ["start", "end"]);
  assert.equal(f[1].caption, "Grizzle's secret: no stirring needed.");
  assert.equal(f[1].value, 2);
  assert.equal(f[1].outcome, "lucky");
  assert.deepEqual(f[1].chips, [], "an empty pot, not a request to name the stew");
});

test("a working copy, snip before add: the cauldron shows n while it is snipped, the editor the line that ran last", () => {
  const f = frames("copy-snip-first");
  assert.deepEqual(f.map((x) => x.kind), ["start", "digit", "digit", "digit", "digit", "pour", "digit", "digit", "pour", "digit", "digit", "pour", "end"]);
  assert.equal(f[1].name, "n");
  assert.equal(f[1].caption, "Peek: 5 into the stew (total 5). Snip! 9875 → 987.");
  assert.equal(f[1].line, 8, "total = total + digit ran after the snip");
  assert.equal(f[5].name, "num");
  assert.deepEqual(f.at(-1)!.history, [9875, 29, 11, 2]);
});

test("a wrong peek is drawn as the code added it, and the caption says so", () => {
  const f = frames("wrong-peek");
  assert.deepEqual(f[1].chips?.map((c) => c.value), [987]);
  assert.equal(f[1].off, true);
  assert.match(f[1].caption, /^Your code added 987 to the stew, but the last digit of 9875 is 5\./);
  assert.equal(f[5].caption, "Pour the stew back in: num = 1094. Still 4 digits. Again!");
});

test("a 10-digit hidden case keeps one frame per digit and stays under 30 frames; a 0 digit still gets its chip", () => {
  const f = frames("hidden-10-digits");
  assert.equal(f.filter((x) => x.kind === "digit").length, 10 + 2 + 2);
  assert.ok(f.length < MAX_FRAMES, `${f.length} frames`);
  const zero = f.find((x) => x.caption.startsWith("Peek: 0"));
  assert.ok(zero, "10 → 1 peeks a 0");
  assert.equal(zero.off, false);
  assert.deepEqual(f.at(-1)!.history, [2147483647, 46, 10, 1]);
});

test("a crash ends on the error; one digit is its own lucky number", () => {
  const crash = frames("crash");
  assert.match(crash.at(-1)!.caption, /^The cauldron boiled over: ZeroDivisionError/);
  const seven = frames("seven");
  assert.deepEqual(seven.map((x) => x.kind), ["start", "end"]);
  assert.equal(seven[1].caption, "7 already has one digit: it's its own lucky number.");
});

test("a stew that never stops folds into the end frame", () => {
  // `total = 0` outside the outer loop: the stew keeps growing and the runner's loop guard stops it.
  const events: TimelineEvent[] = [{ i: 0, kind: "call", fn: "add_digits", line: 1, vars: { num: 9875 } }];
  const add = (line: number, vars: Record<string, unknown>) => events.push({ i: events.length, kind: "line", line, vars });
  let num = 9875;
  let total = 0;
  add(2, { num });
  for (let round = 0; round < 40; round += 1) {
    add(3, { num, total });
    while (num > 0) {
      add(5, { num, total });
      total += num % 10;
      add(6, { num, total });
      num = Math.floor(num / 10);
      add(4, { num, total });
    }
    add(7, { num, total });
    num = total;
  }
  events.push({ i: events.length, kind: "outcome", status: "loop_guard" });
  const replay = { ...REC.reference, status: "loop_guard", passed: false, actual: null, error: { kind: "loop_guard", message: "loop guard" }, events } as ReplayCase;
  const f = buildCauldronFrames(replay)!;
  assert.equal(f.length, MAX_FRAMES);
  assert.match(f.at(-1)!.caption, /^The spell never stopped/);
  const stale = f.find((x) => x.chips?.some((c) => c.stale));
  assert.ok(stale, "round 2 starts with last round's stew still in the pot");
  assert.match(stale.caption, /^Your stew still holds 29 from the last round: total wasn't set back to 0\./);
});

test("mini quests: peek, snip and the digit stew reuse the cauldron; the tax form keeps the generic replay", () => {
  const peek = frames("goblin-peek-last-coin");
  assert.deepEqual(peek.map((x) => x.kind), ["start", "end"]);
  assert.equal(peek[1].peeked, 4);
  assert.equal(peek[1].caption, "Peek! The last coin of 1234 is 4: n % 10.");
  const snip = frames("goblin-snip");
  assert.equal(snip[1].value, 123);
  assert.equal(snip[1].snipped, "4");
  const wrongSnip = frames("snip-wrong");
  assert.equal(wrongSnip[1].caption, "Your code returned 4, but snipping the last digit off 1234 leaves 123.");
  const stew = frames("goblin-digit-stew");
  assert.deepEqual(stew.map((x) => x.kind), ["start", "digit", "digit", "digit", "digit", "end"]);
  assert.deepEqual(stew.at(-1)!.chips?.map((c) => c.value), [1, 2, 3, 4]);
  assert.equal(stew.at(-1)!.caption, "Every digit is in the stew: total = 10.");
  assert.equal(buildCauldronFrames(REC["goblin-tax-form"]), null);
  assert.equal(cauldronKind("subtract_product_and_sum"), null);
});

test("Quest 5: digit tiles get a ✓/✗ for what the code counted; a wrong skip is flagged", () => {
  const right = frames("goblin-digits-divide");
  assert.deepEqual(right.at(-1)!.marks?.map((m) => m?.counted), [true, true, true, true]);
  assert.equal(right[1].peekIndex, 3, "the last digit is peeked first");
  assert.deepEqual(right[1].copy, { name: "n", value: 124 }, "the snipped copy, while num stays whole");
  assert.equal(right[1].caption, "Peek: 8. 1248 % 8 == 0, so it divides (count 1). Snip! 1248 → 124.");
  const wrong = frames("divide-wrong");
  assert.deepEqual(wrong.at(-1)!.marks?.map((m) => m && [m.counted, m.off]), [[false, true], [true, false], [false, true], [true, false]]);
  assert.equal(wrong[2].caption, "Your code skipped 3, but 1236 % 3 == 0. Snip! 123 → 12.");
  assert.equal(wrong.at(-1)!.value, 1236, "num stays whole");
});

test("preview shows the example's number, never the answer; aria-label starts with the caption", () => {
  const preview = cauldronPreview("add_digits", { num: 9875 })!;
  assert.equal(preview.kind, "spell");
  assert.equal(preview.value, 9875);
  assert.doesNotMatch(preview.caption, /\b2\b|29|11/);
  assert.equal(cauldronPreview("subtract_product_and_sum", { n: 234 }), null);
  for (const frame of frames("reference")) assert.ok(describeFrame(frame).startsWith(frame.caption));
  assert.match(describeFrame(frames("reference")[4]), /Stew, newest first: 9 \+ 8 \+ 7 \+ 5 = 29\./);
});
