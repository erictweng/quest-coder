import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowedTarget, parseStages, percentile, summarizeStage, verdict, type Outcome } from "../../scripts/load_test_runner.ts";

const outcome = (over: Partial<Outcome>): Outcome => ({ stage: 0, startedAt: 0, ms: 500, status: 200, instance: "a", expectPass: true, passed: true, ...over });

test("percentiles use the nearest rank", () => {
  const times = Array.from({ length: 100 }, (_, index) => index + 1);
  assert.equal(percentile(times, 50), 50);
  assert.equal(percentile(times, 95), 95);
  assert.equal(percentile(times, 99), 99);
  assert.equal(percentile([], 95), null);
  assert.equal(percentile([7], 95), 7);
});

test("a step counts only the Submits sent during it, and only graded ones in the timings", () => {
  const outcomes = [
    outcome({ ms: 400 }), outcome({ ms: 600, instance: "b" }), outcome({ status: 429, ms: 5 }),
    outcome({ status: 503, ms: 10 }), outcome({ status: "timeout", ms: 15000 }), outcome({ stage: 1, ms: 9000, instance: "c" })
  ];
  const summary = summarizeStage(outcomes, 0, 50, 10, new Set(["a"]));
  assert.equal(summary.sent, 5);
  assert.equal(summary.submitsPerSecond, 0.5);
  assert.equal(summary.ok, 2);
  assert.equal(summary.busy, 1);
  assert.equal(summary.busyRate, 0.2);
  assert.equal(summary.serverErrors, 1);
  assert.equal(summary.timeouts, 1);
  assert.equal(summary.p95, 600);
  assert.equal(summary.instances, 2);
  assert.equal(summary.newInstances, 1);
});

test("a wrong verdict under load is caught", () => {
  const summary = summarizeStage([outcome({ expectPass: true, passed: false }), outcome({ expectPass: false, passed: false })], 0, 2, 1, new Set());
  assert.equal(summary.wrongVerdicts, 1);
  assert.equal(verdict(summary).ok, false);
});

test("the S2 targets: p95 under 2 s, under 0.5% busy, no failures", () => {
  const healthy = summarizeStage(Array.from({ length: 1000 }, () => outcome({ ms: 800 })), 0, 1000, 60, new Set());
  assert.deepEqual(verdict(healthy), { ok: true, reasons: [] });
  const slow = summarizeStage([outcome({ ms: 2500 })], 0, 1, 1, new Set());
  assert.equal(verdict(slow).ok, false);
  const busy = summarizeStage([...Array.from({ length: 199 }, () => outcome({})), outcome({ status: 429 })], 0, 200, 1, new Set());
  assert.equal(busy.busyRate, 0.005);
  assert.equal(verdict(busy).ok, false);
});

test("steps must be whole, positive and never go down", () => {
  assert.deepEqual(parseStages(undefined), [50, 200, 500, 1000, 1500]);
  assert.deepEqual(parseStages("5, 10"), [5, 10]);
  assert.throws(() => parseStages("10,5"));
  assert.throws(() => parseStages("0"));
  assert.throws(() => parseStages("a"));
});

test("only localhost or a staging runner can be load-tested", () => {
  assert.equal(isAllowedTarget("http://127.0.0.1:8787"), true);
  assert.equal(isAllowedTarget("https://quest-coder-runner-staging-abc-uw.a.run.app"), true);
  assert.equal(isAllowedTarget("https://quest-coder-runner-abc-uw.a.run.app"), false);
  assert.equal(isAllowedTarget("https://quest-coder-runner-abc-uw.a.run.app", true), true);
});
