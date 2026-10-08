import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { repeatedWorkMessage } from "../../lib/repeated-work.ts";
import { buildStairs } from "../../lib/stairs-replay.ts";

// A real run (runner/quest_runner.py): naive climbStairs(10) stopped by a call budget of 40.
const { replay } = JSON.parse(readFileSync("tests/unit/fixtures/repeated-work-replay.json", "utf8"));

test("repeated work says how many times the same value was recomputed", () => {
  assert.equal(
    repeatedWorkMessage({ repeatedCount: 3081, repeatedCall: "climbStairs(2)", calls: 10_001, limit: 10_000 }),
    "Too much repeated work: your answer logic may be right, but it recomputed the same value 3,081 times. Save answers you've already worked out."
  );
  // No repeated argument to point at: fall back to the total number of calls, then to plain words.
  assert.match(repeatedWorkMessage({ calls: 10_001 }), /made 10,001 function calls\. Save answers/);
  assert.match(repeatedWorkMessage({ repeatedCount: 1, calls: 12 }), /made 12 function calls/);
  assert.match(repeatedWorkMessage(null), /^Too much repeated work: your answer logic may be right/);
  for (const message of [repeatedWorkMessage(null), repeatedWorkMessage({ repeatedCount: 5 })]) {
    assert.doesNotMatch(message, /terminate|base case/i, "never the old loop_guard advice");
  }
});

test("the recorded run carries the counts the combat log shows", () => {
  assert.equal(replay.status, "repeated_work");
  assert.deepEqual(replay.budget, { enabled: true, limit: 40, used: 41, unit: "call", exceeded: true });
  assert.equal(replay.error.kind, "repeated_work");
  assert.equal(replay.error.repeatedCall, "climbStairs(1)");
  assert.equal(replay.error.repeatedCount, 11);
  assert.equal(repeatedWorkMessage(replay.error), "Too much repeated work: your answer logic may be right, but it recomputed the same value 11 times. Save answers you've already worked out.");
});

test("the castle staircase ends on repeated work, not on a stuck loop or a crash", () => {
  const end = buildStairs(replay, replay.events, replay.events.length - 1);
  assert.equal(end.mode, "recursion");
  assert.deepEqual(end.outcome, { kind: "repeated", message: repeatedWorkMessage(replay.error) });
  assert.match(end.caption, /recomputed the same value 11 times/);
  assert.equal(end.failedStep, null);
  // Before the end there is no verdict yet.
  assert.equal(buildStairs(replay, replay.events, 5).outcome, null);
});
