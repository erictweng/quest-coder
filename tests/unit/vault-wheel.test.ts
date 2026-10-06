import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineEvent } from "../../lib/game-types.ts";
import { describeWheel, seamAfter, stillPossible, wheelArc, wheelPoint, wheelStateAt } from "../../lib/vault-wheel.ts";

const read = (i: number, index: number, vars: Record<string, unknown>): TimelineEvent => ({ i, kind: "read", ref: { structure: "array", name: "nums", index }, vars });

test("chest 0 sits at the gate (bottom) and indexes run clockwise", () => {
  assert.deepEqual(wheelPoint(0, 12, 100), [0, 100]);
  const [x3, y3] = wheelPoint(3, 12, 100); // a quarter turn clockwise from the bottom = left
  assert.ok(x3 < -99 && Math.abs(y3) < 1);
  const [x6, y6] = wheelPoint(6, 12, 100);
  assert.ok(Math.abs(x6) < 1 && y6 < -99);
});

test("arcs pick the large-arc flag past half a turn and close for the whole ring", () => {
  assert.match(wheelArc(0, 2, 12, 50), / 0 0 1 /);
  assert.match(wheelArc(0, 8, 12, 50), / 0 1 1 /);
  assert.equal((wheelArc(0, 11, 12, 50).match(/A /g) ?? []).length, 2);
});

test("the seam is the one drop", () => {
  assert.equal(seamAfter([40, 47, 55, 63, 71, 84, 96, 5, 12, 18, 23, 31]), 6);
  assert.equal(seamAfter([1, 2, 3]), -1);
});

test("replay state: lanterns from variables, distinct chests opened, returned chest at the outcome", () => {
  const events: TimelineEvent[] = [
    { i: 0, kind: "line", vars: { lo: 0, hi: 11 } },
    read(1, 5, { lo: 0, hi: 11, mid: 5 }),
    read(2, 0, { lo: 0, hi: 11, mid: 5 }),
    read(3, 5, { lo: 0, hi: 11, mid: 5 }),
    { i: 4, kind: "line", vars: { lo: 6, hi: 11, mid: 5 } },
    read(5, 8, { lo: 6, hi: 11, mid: 8 }),
    { i: 6, kind: "outcome", status: "passed" }
  ];
  const s3 = wheelStateAt(events, 3, 12, 8);
  assert.deepEqual(s3.opened, [5, 0], "re-reading chest 5 is free");
  assert.equal(s3.reading, 5);
  assert.equal(s3.found, null);
  const s4 = wheelStateAt(events, 4, 12, 8);
  assert.deepEqual([s4.lo, s4.mid, s4.hi, s4.reading], [6, 5, 11, null]);
  assert.equal(stillPossible(s4, 12), 6);
  const end = wheelStateAt(events, 6, 12, 8);
  assert.equal(end.found, 8);
  assert.equal(wheelStateAt(events, 6, 12, "left").found, null, "a word answer marks no chest");
  assert.equal(wheelStateAt([{ i: 0, kind: "line", vars: { lo: 0, hi: 99 } }], 0, 12).hi, null, "out-of-range values show no lantern");
});

test("descriptions say what the wheel shows", () => {
  assert.equal(describeWheel(12, 18, null, 10), "Vault of 12 chests, all closed. Find #18. 10 lockpicks.");
  const text = describeWheel(12, 18, { lo: 6, mid: 8, hi: 11, opened: [5, 0, 8], reading: 8, found: null }, 10);
  assert.match(text, /Lanterns: lo 6, mid 8, hi 11\. 3 of 10 lockpicks used\. 6 still possible\./);
});
