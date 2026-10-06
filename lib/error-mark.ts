/**
 * Error marks in the code editor: after Run / Submit, the first error that has a line gets a red bar on that line
 * and a squiggle under the exact spot. Pure helpers (no React) so they can be unit-tested.
 */

export type ErrorMark = { line: number; col?: number; endCol?: number };

type ErrorLike = { line?: number | null; col?: number; endCol?: number } | null | undefined;

/** The first case whose error points at a line (hidden-case errors are redacted and have none). */
export function firstErrorMark(cases: { error?: ErrorLike }[] | null | undefined): ErrorMark | null {
  for (const testCase of cases ?? []) {
    const error = testCase.error;
    if (!error || typeof error.line !== "number" || error.line < 1) continue;
    const mark: ErrorMark = { line: error.line };
    if (typeof error.col === "number" && error.col >= 1) {
      mark.col = error.col;
      if (typeof error.endCol === "number" && error.endCol > error.col) mark.endCol = error.endCol;
    }
    return mark;
  }
  return null;
}

/**
 * Follow an edit. Typing on the marked line clears the mark; edits above it move it with its line (adding a line
 * above line 5 makes it line 6); edits below leave it alone. One edit = one changed block of lines, found by
 * trimming the lines both versions share at the top and at the bottom.
 */
export function shiftErrorMark(mark: ErrorMark | null, before: string, after: string): ErrorMark | null {
  if (!mark || before === after) return mark;
  const a = before.split("\n");
  const b = after.split("\n");
  const shortest = Math.min(a.length, b.length);
  let top = 0;
  while (top < shortest && a[top] === b[top]) top += 1;
  let bottom = 0;
  while (bottom < shortest - top && a[a.length - 1 - bottom] === b[b.length - 1 - bottom]) bottom += 1;
  const index = mark.line - 1;
  if (index < top) return mark;
  if (index >= a.length - bottom) return { ...mark, line: mark.line + (b.length - a.length) };
  return null;
}

/** Narrowest squiggle, in characters: a single-character spot (a missing ":") is otherwise hard to see. */
export const MIN_SQUIGGLE = 2;

/**
 * The 0-based [start, end) characters to underline on `text`. With no column, underline the whole line (minus
 * indentation). The end may run past the text (a missing ":" at the end of a line): the squiggle draws over spaces.
 */
export function squiggleRange(text: string, mark: ErrorMark): { start: number; end: number } {
  if (mark.col === undefined) {
    const start = text.length - text.trimStart().length;
    const end = Math.max(text.trimEnd().length, start + MIN_SQUIGGLE);
    return { start, end };
  }
  const start = Math.min(Math.max(0, mark.col - 1), text.length);
  const end = Math.max(mark.endCol !== undefined ? mark.endCol - 1 : start + 1, start + MIN_SQUIGGLE);
  return { start, end };
}
