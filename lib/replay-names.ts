/**
 * The variable names the runner records whatever their type (`TRACKED_NAMES` in runner/quest_runner.py), mirrored so
 * scenes that look values up loosely (any variable equal to an index = a pointer marker) keep to these names. The
 * runner also records every other whole-number local now (prev2, one, x, ...); generic scenes ignore those so they
 * don't sprout extra markers. `tests/unit/replay-names.test.ts` keeps this list equal to the Python one.
 */
export const RUNNER_TRACKED_NAMES: ReadonlySet<string> = new Set([
  "a", "b", "i", "n", "ways", "dp", "memo", "l", "left", "lo", "low", "r", "right", "hi", "high", "mid", "m", "middle",
  "slow", "fast", "prev", "curr", "next", "target",
  "acorns", "rest", "c", "row", "j",
  "scroll", "stack", "scores", "score_list", "record", "records", "points", "st", "res", "result", "ans", "call", "op",
  "operation", "score", "top", "second",
  "richest", "total", "totals", "chest", "pouch",
  "x", "y", "step", "steps", "count", "letter",
  "book", "mask", "masks", "word", "found", "g",
  "num", "digit", "product",
  "cost"
]);

/** Only the variables recorded by name (drops the extra whole-number locals). */
export function trackedOnly(vars: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(vars).filter(([name]) => RUNNER_TRACKED_NAMES.has(name)));
}
