import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types.ts";
import { readFileSync } from "node:fs";
import { applyCall, buildScrollFrames, callKind, describeFrame, scrollIn, scrollPreview } from "../../lib/joust-scroll.ts";

/** A timeline shaped like the runner's for `for call in operations:` (line 3) with the body on lines 4-11. */
function tournament(calls: string[], step: (scroll: number[], call: string) => number[] | "raise", returned?: unknown): ReplayCase {
  const events: TimelineEvent[] = [];
  const add = (e: Omit<TimelineEvent, "i">) => events.push({ i: events.length, ...e });
  let scroll: number[] = [];
  add({ kind: "line", line: 2, vars: {} });
  let error: ReplayCase["error"] = null;
  for (let k = 0; k < calls.length; k += 1) {
    add({ kind: "line", line: 3, vars: { scroll: [...scroll] } });
    add({ kind: "read", line: 3, ref: { structure: "array", name: "operations", index: k }, value: calls[k], vars: { scroll: [...scroll], call: calls[k - 1] } });
    add({ kind: "line", line: 4, vars: { scroll: [...scroll], call: calls[k] } });
    const next = step(scroll, calls[k]);
    if (next === "raise") { error = { kind: "runtime_error", message: "IndexError: pop from empty list", line: 5 }; break; }
    add({ kind: "line", line: callKind(calls[k]) === "tear" ? 5 : callKind(calls[k]) === "double" ? 7 : callKind(calls[k]) === "combo" ? 9 : 11, vars: { scroll: [...scroll], call: calls[k] } });
    scroll = next;
  }
  if (!error) add({ kind: "line", line: 12, vars: { scroll: [...scroll] } });
  const actual = error ? null : returned ?? scroll.reduce((a, b) => a + b, 0);
  const expected = calls.reduce<number[]>((s, c) => applyCall(s, c) ?? s, []).reduce((a, b) => a + b, 0);
  const passed = !error && actual === expected;
  add({ kind: "outcome", status: error ? "runtime_error" : passed ? "passed" : "wrong_answer", expected, actual: actual ?? undefined });
  return { caseId: "tournament-day", status: error ? "runtime_error" : passed ? "passed" : "wrong_answer", passed, expected, actual, error, budget: { enabled: false, used: 0, unit: "array_read", exceeded: false }, summary: { durationMs: 1, eventCount: events.length, truncated: false }, input: { structure: "array", values: [], expectedIndex: expected }, arguments: { operations: calls }, events };
}
const DAY = ["5", "-2", "4", "C", "D", "9", "+", "+"];
const right = (s: number[], c: string) => applyCall(s, c)!;

test("one frame per call from the real timeline, then sunset with the total", () => {
  const frames = buildScrollFrames(tournament(DAY, right))!;
  assert.equal(frames.length, DAY.length + 2);
  assert.deepEqual(frames.map((f) => f.kind), ["start", "write", "write", "write", "tear", "double", "write", "combo", "combo", "end"]);
  assert.deepEqual(frames[0].lines, []);
  assert.deepEqual(frames[4].lines, [5, -2], "C tears off the top line");
  assert.equal(frames[4].torn, 4);
  assert.deepEqual(frames[5].lines, [5, -2, -4]);
  assert.deepEqual(frames[5].read, [1], "D reads the top line");
  assert.deepEqual(frames[7].read, [2, 3], "+ reads the top two lines");
  assert.deepEqual(frames[8].lines, [5, -2, -4, 9, 5, 14]);
  assert.equal(frames[9].total, 27);
  assert.match(frames[9].caption, /5 \+ -2 \+ -4 \+ 9 \+ 5 \+ 14 = 27/);
  assert.equal(frames[4].line, 5, "the editor line is the one that changed the scroll, not the loop header");
  assert.match(frames[4].caption, /That doesn't count!.*tears off 4/);
  assert.match(frames[7].caption, /COMBO! Top two lines: 9 \+ -4 = 5/);
});

test("a wrong-order combo draws what the code really wrote and says so", () => {
  const wrong = (s: number[], c: string) => (c === "+" ? [...s, s[0] + s[1]] : right(s, c));
  const frames = buildScrollFrames(tournament(DAY, wrong))!;
  assert.deepEqual(frames[7].lines, [5, -2, -4, 9, 3], "5 + -2 from the bottom of the scroll");
  assert.equal(frames[7].mismatch, true);
  assert.match(frames[7].caption, /should|But your code wrote 3/);
  assert.equal(frames.at(-1)!.mismatch, true);
});

test("a crash stops the frames at the call that broke", () => {
  const frames = buildScrollFrames(tournament(["1", "C", "C"], (s, c) => (c === "C" && !s.length ? "raise" : right(s, c))))!;
  assert.deepEqual(frames.map((f) => f.kind), ["start", "write", "tear", "tear", "end"]);
  assert.match(frames.at(-1)!.caption, /The scroll tore: IndexError/);
});

test("a list under another name is still found; none found says so in words", () => {
  assert.deepEqual(scrollIn({ stack: [1, 2] }), [1, 2]);
  assert.equal(scrollIn({ call: "C", i: 3 }), null);
  const replay = tournament(["3"], right);
  for (const e of replay.events) if (e.vars) e.vars = Object.fromEntries(Object.entries(e.vars).filter(([k]) => k !== "scroll"));
  const frames = buildScrollFrames(replay)!;
  assert.equal(frames[1].lines, null);
  assert.match(describeFrame(frames[1], ["3"]), /wasn't found/);
});

test("scroll quests: one change to the scroll they're given, the kind read from what changed", () => {
  const base = tournament(["1"], right);
  const quest = (scroll: number[], actual: number[]): ReplayCase => ({ ...base, arguments: { scroll }, actual, expected: actual, passed: true, events: [{ i: 0, kind: "line", line: 3, vars: { scroll } }, { i: 1, kind: "outcome", status: "passed" }] });
  assert.deepEqual(buildScrollFrames(quest([5, 2, 4], [5, 2]))!.map((f) => f.kind), ["start", "tear", "end"]);
  assert.equal(buildScrollFrames(quest([5, -2], [5, -2, -4]))![1].kind, "double");
  assert.equal(buildScrollFrames(quest([1, 2, 3], [1, 2, 3, 5]))![1].kind, "combo");
  assert.equal(buildScrollFrames({ ...base, arguments: { shout: "5" } }), null, "Quest 1 has no scroll");
});

test("preview before the first Run shows the example's calls and a blank scroll; captions say it in words", () => {
  assert.deepEqual(scrollPreview({ operations: DAY }), { calls: DAY, lines: [] });
  assert.deepEqual(scrollPreview({ scroll: [5, 2] }), { calls: null, lines: [5, 2] });
  assert.equal(scrollPreview({ shout: "5" }), null);
  const frames = buildScrollFrames(tournament(DAY, right))!;
  assert.equal(describeFrame(frames[5], DAY), `Call 5 of 8: D. ${frames[5].caption} Royal Scroll, top line first: -4, -2, 5.`);
});

test("a real runner timeline (reference solution, tournament day) plays as the mockup does", () => {
  // Recorded with runner/quest_runner.py run_submission on the boss reference (tests/unit/fixtures/joust-tournament-day.json).
  const replay = JSON.parse(readFileSync("tests/unit/fixtures/joust-tournament-day.json", "utf8")) as ReplayCase;
  const frames = buildScrollFrames(replay)!;
  assert.deepEqual(frames.map((f) => f.kind), ["start", "write", "write", "write", "tear", "double", "write", "combo", "combo", "end"]);
  assert.deepEqual(frames.map((f) => f.lines), [[], [5], [5, -2], [5, -2, 4], [5, -2], [5, -2, -4], [5, -2, -4, 9], [5, -2, -4, 9, 5], [5, -2, -4, 9, 5, 14], [5, -2, -4, 9, 5, 14]]);
  assert.deepEqual(frames.map((f) => f.line), [3, 11, 11, 11, 5, 7, 11, 9, 9, undefined]);
  assert.equal(frames.at(-1)!.total, 27);
  assert.ok(frames.every((f) => !f.mismatch));
});
