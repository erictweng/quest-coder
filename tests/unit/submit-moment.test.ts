import assert from "node:assert/strict";
import { test } from "node:test";
import { BOSS_SUSPENSE_MS, failedReplayLabel, failureLine, submitAnimates, SUSPENSE_MS, suspenseMs } from "../../lib/submit-moment.ts";

const replay = (status: string, extra: Record<string, unknown> = {}) => ({ caseId: "c", status, events: [{ kind: "line", line: 2 }], ...extra });
const result = (over: Record<string, unknown>) => ({
  passed: false, cases: [{ status: "passed" }, { status: "wrong_answer" }],
  replay: replay("wrong_answer", { expected: 89, actual: 55 }),
  execution: { passes: [], replayCaseIndex: 1, mode: "submit", suiteSize: 12, replayFailed: true },
  ...over
}) as never;

test("Submit opens on the animation; Run, syntax errors and empty replays don't", () => {
  assert.equal(submitAnimates(result({})), true);
  assert.equal(submitAnimates(result({ passed: true, cases: [{ status: "passed" }], replay: replay("passed") })), true);
  assert.equal(submitAnimates(result({ execution: { passes: [], replayCaseIndex: 0, mode: "run" } })), false, "Run keeps the case list first");
  assert.equal(submitAnimates(result({ cases: [{ status: "compile_error" }] })), false, "a syntax error never ran");
  assert.equal(submitAnimates(result({ replay: { ...replay("passed"), events: [] } })), false);
  assert.equal(submitAnimates(result({ replay: null })), false);
  assert.equal(submitAnimates(null), false);
});

test("the failed case is named and the log says what went wrong", () => {
  assert.equal(failedReplayLabel(result({})), "Hidden case 2 of 12 · failed");
  assert.equal(failedReplayLabel(result({ execution: { passes: [], replayCaseIndex: 0, mode: "submit" } })), null, "an older runner replays the usual case");
  assert.equal(failureLine(result({})), "Expected 89, got 55.");
  assert.equal(failureLine(result({ replay: replay("runtime_error", { error: { kind: "runtime_error", message: "ZeroDivisionError: division by zero", line: 2 } }) })), "ZeroDivisionError: division by zero");
  assert.equal(failureLine(result({ passed: true })), null);
});

test("bosses hold the suspense longer", () => {
  assert.equal(suspenseMs(false), SUSPENSE_MS);
  assert.equal(suspenseMs(true), BOSS_SUSPENSE_MS);
  assert.ok(BOSS_SUSPENSE_MS > SUSPENSE_MS);
});
