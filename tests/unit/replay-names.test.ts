import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RUNNER_TRACKED_NAMES, trackedOnly } from "../../lib/replay-names.ts";

test("the scenes' tracked-name list matches the runner's TRACKED_NAMES", () => {
  const source = readFileSync("runner/quest_runner.py", "utf8");
  const block = /^TRACKED_NAMES = \{\n([\s\S]*?)^\}/m.exec(source);
  assert.ok(block, "TRACKED_NAMES block found");
  const python = new Set([...block[1].matchAll(/^\s*"([^"]+)",/gm)].map((match) => match[1]));
  assert.ok(python.size > 40, `parsed ${python.size} names`);
  assert.deepEqual([...RUNNER_TRACKED_NAMES].sort(), [...python].sort());
});

test("generic scenes keep only the tracked names, dropping the extra whole-number locals", () => {
  assert.deepEqual(trackedOnly({ lo: 0, mid: 3, hi: 6, prev2: 3, current: 5, one: 1 }), { lo: 0, mid: 3, hi: 6 });
});
