import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRevisionRecord } from "../../lib/client-progress.ts";

// The page re-saves whenever savedCodeVersions changes identity. Returning a new object for an
// unchanged merge made every save response trigger another save (an endless ~0.5s save loop).
test("mergeRevisionRecord keeps the same object when nothing changes", () => {
  const current = { a: 3, b: 1 };
  assert.equal(mergeRevisionRecord(current, { a: 3 }), current);
  assert.equal(mergeRevisionRecord(current, { a: 2, b: 1 }), current);
  assert.equal(mergeRevisionRecord(current, {}), current);
});

test("mergeRevisionRecord takes the newest revision per key", () => {
  const current = { a: 3, b: 1 };
  const merged = mergeRevisionRecord(current, { a: 2, b: 4, c: 1 });
  assert.notEqual(merged, current);
  assert.deepEqual(merged, { a: 3, b: 4, c: 1 });
  assert.deepEqual(current, { a: 3, b: 1 }, "input is not mutated");
});
