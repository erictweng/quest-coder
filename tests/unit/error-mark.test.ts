import assert from "node:assert/strict";
import { test } from "node:test";
import { firstErrorMark, shiftErrorMark, squiggleRange } from "../../lib/error-mark.ts";

const CODE = ["def climb(n):", "    a, b = 1, 2", "    for i in range(n)", "        a, b = b, a + b", "    return b"].join("\n");
const edit = (code: string, line: number, text: string) => code.split("\n").map((l, i) => (i === line - 1 ? text : l)).join("\n");

test("the first error with a line is the one that gets marked", () => {
  assert.equal(firstErrorMark(null), null);
  assert.equal(firstErrorMark([{ error: null }, { error: { line: null } }]), null, "wrong answers and redacted hidden errors have no line");
  assert.deepEqual(firstErrorMark([{ error: null }, { error: { line: 4, col: 9, endCol: 14 } }, { error: { line: 2 } }]), { line: 4, col: 9, endCol: 14 });
  assert.deepEqual(firstErrorMark([{ error: { line: 3, col: 5, endCol: 5 } }]), { line: 3, col: 5 }, "an empty span keeps only the start");
  assert.deepEqual(firstErrorMark([{ error: { line: 3, col: 0 } }]), { line: 3 }, "no usable column: whole line");
});

test("typing on the marked line clears the mark", () => {
  const mark = { line: 3, col: 22 };
  assert.equal(shiftErrorMark(mark, CODE, edit(CODE, 3, "    for i in range(n):")), null);
  // Splitting the marked line with Enter also changes it.
  assert.equal(shiftErrorMark(mark, CODE, edit(CODE, 3, "    for i in\n range(n)")), null);
  // Deleting the marked line.
  assert.equal(shiftErrorMark(mark, CODE, CODE.split("\n").filter((_, i) => i !== 2).join("\n")), null);
});

test("edits above move the mark with its line; edits below leave it alone", () => {
  const mark = { line: 3, col: 22 };
  const lines = CODE.split("\n");
  const added = [lines[0], "    # count the ways", ...lines.slice(1)].join("\n");
  assert.deepEqual(shiftErrorMark(mark, CODE, added), { line: 4, col: 22 });
  const removed = [lines[0], ...lines.slice(2)].join("\n");
  assert.deepEqual(shiftErrorMark(mark, CODE, removed), { line: 2, col: 22 });
  assert.deepEqual(shiftErrorMark(mark, CODE, edit(CODE, 2, "    a, b = 1, 3")), mark, "same line count above: no move");
  assert.deepEqual(shiftErrorMark(mark, CODE, edit(CODE, 5, "    return a")), mark);
  assert.deepEqual(shiftErrorMark(mark, CODE, `${CODE}\n# done`), mark);
  // Enter at the end of the line just above the mark pushes it down one line.
  assert.deepEqual(shiftErrorMark(mark, CODE, edit(CODE, 2, "    a, b = 1, 2\n")), { line: 4, col: 22 });
});

test("the squiggle covers the exact spot, at least two characters wide", () => {
  const line = "    for i in range(n)";
  // A missing ':' points just past the end of the line: still a visible 2-character squiggle.
  assert.deepEqual(squiggleRange(line, { line: 3, col: line.length + 1 }), { start: line.length, end: line.length + 2 });
  assert.deepEqual(squiggleRange("        a = dp[i]", { line: 1, col: 13, endCol: 18 }), { start: 12, end: 17 });
  assert.deepEqual(squiggleRange("x", { line: 1, col: 1 }), { start: 0, end: 2 });
  // No column (older runner): the whole line without its indentation.
  assert.deepEqual(squiggleRange("    return b  ", { line: 1 }), { start: 4, end: 12 });
  assert.deepEqual(squiggleRange("", { line: 1 }), { start: 0, end: 2 });
  // A column past the end of the text is clamped to the end.
  assert.deepEqual(squiggleRange("ab", { line: 1, col: 9 }), { start: 2, end: 4 });
});
