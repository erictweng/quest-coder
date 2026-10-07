import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types.ts";
import { FOLD_KEEP, LINE_ALL_GUESTS_MAX, buildMasqFrames, describeMasq, guestState, lineLayout, masqCase, masqCaseOf, masqPreview, masqVars, trueTally } from "../../lib/masquerade-line.ts";

/** Real runner recordings (runner/quest_runner.py run_submission, mode "run", replay_test = the case). */
const REC = JSON.parse(readFileSync("tests/unit/fixtures/masquerade-replays.json", "utf8")) as Record<string, ReplayCase>;

test("boss, loveleetcode: pass 1 fills the book one guest per frame, pass 2 looks up until guest 2 wins", () => {
  const frames = buildMasqFrames(REC["boss-right"])!;
  assert.deepEqual(frames.map((f) => f.kind), ["start", ...Array(12).fill("write"), "look", "look", "look", "end"]);
  assert.deepEqual(frames.slice(1, 13).map((f) => f.guest), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(frames[5].caption, 'Guest 4 wears L. Copied! book["l"] is now 2.');
  assert.equal(frames[5].hot, "l");
  assert.deepEqual(frames[5].book, { l: 2, o: 1, v: 1, e: 1 });
  // The editor line is the one that changed the book: line 7 writes a new mask, line 5 adds one more.
  assert.deepEqual(frames.slice(1, 6).map((f) => f.line), [7, 7, 7, 7, 5]);
  assert.deepEqual(frames.slice(13, 16).map((f) => [f.guest, f.look, f.line]), [[0, "l", 9], [1, "o", 9], [2, "v", 10]]);
  assert.match(frames[15].caption, /V = 1\. Nobody copied this mask!/);
  const end = frames.at(-1)!;
  assert.equal(end.winner, 2);
  assert.equal(end.good, true);
  assert.equal(end.caption, "Guest 2 wins the Prize of Originality (a slightly better chair). return 2.");
  assert.ok(frames.every((f) => !f.off));
});

test("pass 1 plays fast and pass 2 slower (decision 9a)", () => {
  const frames = buildMasqFrames(REC["boss-right"])!;
  const write = frames.find((f) => f.kind === "write")!.ms;
  const look = frames.find((f) => f.kind === "look")!.ms;
  assert.ok(write * 2 <= look, `${write} vs ${look}`);
});

test("pass 2 greys out copied guests and outlines the one of a kind", () => {
  const frames = buildMasqFrames(REC["boss-right"])!;
  const end = frames.at(-1)!;
  assert.equal(guestState(0, "l", end).copied, true);
  assert.equal(guestState(1, "o", end).copied, true);
  assert.equal(guestState(2, "v", end).win, true);
  assert.equal(guestState(3, "e", end).copied, false, "pass 2 never reached guest 3");
  const mid = frames[13];
  assert.equal(guestState(0, "l", mid).cur, true);
});

test("book.get and enumerate solutions draw the same story", () => {
  const frames = buildMasqFrames(REC["boss-get"])!;
  assert.deepEqual(frames.map((f) => f.kind), ["start", ...Array(12).fill("write"), "look", "look", "look", "end"]);
  assert.equal(frames.at(-1)!.winner, 2);
});

test("looking only ahead (aabb): no book, one walk, the code's answer red and the copy dashed (decision 7a)", () => {
  const frames = buildMasqFrames(REC["boss-wrong-aabb"])!;
  assert.deepEqual(frames.map((f) => f.kind), ["start", "visit", "visit", "end"]);
  assert.ok(frames.every((f) => f.book === null && f.pass === 0));
  assert.equal(frames[2].caption, "Your code stands at guest 1, mask A. It stops here: return 1.");
  const end = frames.at(-1)!;
  assert.equal(end.winner, 1);
  assert.deepEqual(end.copies, [0]);
  assert.equal(end.off, true);
  assert.equal(end.caption, "Your code crowned guest 1 (A), but guest 0 wears A too… Everyone came in pairs, so the answer is -1.");
  assert.equal(guestState(1, "a", end).bad, true);
  assert.equal(guestState(0, "a", end).twin, true);
  // True tallies appear only on the end frame: the walk frames point at nothing.
  assert.ok(frames.slice(0, -1).every((f) => f.copies.length === 0 && f.winner === null));
  assert.match(describeMasq(end, "aabb"), /^One walk, no book\. Your code crowned guest 1.*No tally book in your code\./);
});

test("a wrong lookup (== 2) is drawn as the code ran it; only the end says where it went wrong", () => {
  const frames = buildMasqFrames(REC["boss-off"])!;
  const end = frames.at(-1)!;
  assert.equal(frames.at(-2)!.kind, "look");
  assert.equal(end.winner, 0);
  assert.deepEqual(end.copies, [4]);
  assert.match(end.caption, /^Your code crowned guest 0 \(L\), but guest 4 wears L too… The first one of a kind is guest 2\.$/);
});

test("a crash ends on the code's own error", () => {
  const frames = buildMasqFrames(REC["boss-crash"])!;
  assert.equal(frames.at(-1)!.kind, "end");
  assert.match(frames.at(-1)!.caption, /^Your code dropped the tray: KeyError/);
});

test("mini quests reuse the scene: Q2 counts one mask, Q3 fills the book only, Q5 marks every 1", () => {
  const q2 = buildMasqFrames(REC.q2)!;
  assert.deepEqual(q2.map((f) => f.kind), ["start", ...Array(7).fill("count"), "end"]);
  assert.equal(q2[1].caption, "Guest 0 wears D. A match! count is now 1.");
  assert.equal(q2[3].caption, "Guest 2 wears A. Not D. Walk on.");
  assert.deepEqual(q2.at(-1)!.marked, [0, 1, 3, 4, 6]);
  assert.deepEqual(q2.at(-1)!.book, { d: 5 });

  const q3 = buildMasqFrames(REC.q3)!;
  assert.deepEqual(q3.map((f) => f.kind), ["start", ...Array(7).fill("write"), "end"]);
  assert.ok(q3.every((f) => f.pass === 1));
  assert.match(q3.at(-1)!.caption, /^The tally book is full: \{d: 2, a: 1, z: 2, l: 1, e: 1\}/);

  const q5 = buildMasqFrames(REC.q5)!;
  const looks = q5.filter((f) => f.kind === "look");
  assert.equal(looks.length, 8, "Q5 looks up every guest, it doesn't stop at the first 1");
  assert.deepEqual(q5.at(-1)!.marked, [0, 3, 4, 5, 6]);
  assert.match(looks[0].caption, /found\.append\(0\)/);
  assert.equal(looks[0].line, 17, "the editor follows the append");
});

test("Quest 1's words and Quest 4's sentence keep the generic replay", () => {
  const base = REC["boss-right"];
  assert.equal(buildMasqFrames({ ...base, arguments: { words: ["ada"] } }), null);
  assert.equal(buildMasqFrames({ ...base, arguments: { sentence: "abc" } }), null);
  assert.equal(masqCase({ guests: "ab" }, { a: 1 })!.mode, "tally");
  assert.equal(masqCase({ guests: "ab" }, [0, 1])!.mode, "found");
  assert.equal(masqCaseOf({ ...base, arguments: { guests: "ab" }, expected: undefined, actual: [1] })!.mode, "found", "no expected: read the shape from what came back");
});

/** A synthetic recording shaped like the runner's for the reference boss on a line of n guests. */
function bigBoss(s: string, stopAfterEvents = Infinity): ReplayCase {
  const events: TimelineEvent[] = [];
  const add = (e: Omit<TimelineEvent, "i">) => { if (events.length < stopAfterEvents) events.push({ i: events.length, ...e }); };
  const book: Record<string, number> = {};
  add({ kind: "call", line: 1, fn: "first_uniq_char", vars: {} });
  add({ kind: "line", line: 2, vars: {} });
  for (const mask of s) {
    add({ kind: "line", line: 3, vars: { book: { ...book } } });
    add({ kind: "line", line: 4, vars: { book: { ...book }, mask } });
    add({ kind: "line", line: mask in book ? 5 : 7, vars: { book: { ...book }, mask } });
    book[mask] = (book[mask] ?? 0) + 1;
  }
  add({ kind: "line", line: 3, vars: { book: { ...book } } });
  let answer = -1;
  for (let i = 0; i < s.length; i += 1) {
    add({ kind: "line", line: 8, vars: { book: { ...book }, i: i - 1 < 0 ? undefined : i - 1 } as Record<string, unknown> });
    add({ kind: "line", line: 9, vars: { book: { ...book }, i } });
    if (book[s[i]] === 1) { add({ kind: "line", line: 10, vars: { book: { ...book }, i } }); answer = i; break; }
  }
  if (answer < 0) add({ kind: "line", line: 11, vars: { book: { ...book } } });
  const truncated = events.length >= stopAfterEvents;
  if (!truncated) add({ kind: "outcome", status: "passed", expected: answer, actual: answer });
  for (const e of events) if (e.vars && e.vars.i === undefined) delete e.vars.i;
  return { caseId: "big", status: "passed", passed: true, expected: answer, actual: answer, error: null, budget: { enabled: false, used: 0, unit: "array_read", exceeded: false }, summary: { durationMs: 0, eventCount: events.length, truncated }, input: { structure: "array", values: [], expectedIndex: answer }, arguments: { s }, events };
}

test("long lines fold: each pass keeps its first and last guests, the middle is one frame (decision 8a)", () => {
  const s = "ab".repeat(100) + "z";
  const frames = buildMasqFrames(bigBoss(s))!;
  const writes = frames.filter((f) => f.kind === "write");
  const folds = frames.filter((f) => f.kind === "fold");
  assert.equal(writes.length, 2 * FOLD_KEEP);
  assert.equal(folds.length, 2, "one fold in pass 1, one in pass 2");
  assert.deepEqual(folds[0].fold, { from: FOLD_KEEP, to: s.length - FOLD_KEEP - 1 });
  assert.match(folds[0].caption, /^Guests 12 to 188: the book keeps filling/);
  assert.equal(frames.at(-1)!.winner, 200);
  assert.ok(frames.length < 60, `${frames.length} frames`);
});

test("a recording cut short by the event cap still ends on what the code returned", () => {
  const s = "ab".repeat(400) + "z";
  const replay = bigBoss(s, 3000);
  const frames = buildMasqFrames(replay)!;
  assert.equal(frames.at(-1)!.kind, "end");
  assert.match(frames.at(-1)!.caption, /too long to film to the end/);
});

test("past 24 guests the line squashes the stretch already walked and the stretch still waiting", () => {
  assert.equal(lineLayout(LINE_ALL_GUESTS_MAX, null).length, LINE_ALL_GUESTS_MAX);
  const s = "ab".repeat(100) + "z";
  const frames = buildMasqFrames(bigBoss(s))!;
  const mid = frames.find((f) => f.kind === "write" && f.guest === 190)!;
  const items = lineLayout(s.length, mid);
  assert.deepEqual(items[0], { kind: "guest", index: 0 });
  assert.deepEqual(items[1], { kind: "stretch", from: 1, to: 186, walked: true });
  assert.ok(items.some((item) => item.kind === "guest" && item.index === 190));
  assert.ok(items.length <= LINE_ALL_GUESTS_MAX);
  const end = lineLayout(s.length, frames.at(-1)!);
  assert.ok(end.some((item) => item.kind === "guest" && item.index === 200), "the winner is always drawn");
  const preview = lineLayout(s.length, null);
  assert.deepEqual(preview.at(-1), { kind: "stretch", from: 12, to: 200, walked: false });
});

test("preview shows the example line and an empty book, without the answer; captions and labels say the same", () => {
  assert.deepEqual(masqPreview({ s: "loveleetcode" }, 2), { guests: "loveleetcode", mask: null, mode: "first" });
  assert.deepEqual(masqPreview({ guests: "ddaddbd", mask: "d" }, 5), { guests: "ddaddbd", mask: "d", mode: "count" });
  assert.equal(masqPreview({ words: ["a"] }), null);
  const frames = buildMasqFrames(REC["boss-right"])!;
  for (const f of frames) assert.ok(describeMasq(f, "loveleetcode").includes(f.caption), f.caption);
  assert.equal(masqVars(frames[5], masqCaseOf(REC["boss-right"])!), 'mask = "l" · book["l"] = 2');
  assert.equal(masqVars(frames.at(-1)!, masqCaseOf(REC["boss-right"])!), "return 2");
  assert.deepEqual(trueTally("aab"), { a: 2, b: 1 });
});
