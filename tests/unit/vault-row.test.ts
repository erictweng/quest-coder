import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineEvent } from "../../lib/game-types.ts";
import { describeVault, isChalked, revealedSeam, rowLayout, seamAfter, stillPossible, vaultStateAt, type VaultState } from "../../lib/vault-row.ts";

const read = (i: number, index: number, vars: Record<string, unknown>): TimelineEvent => ({ i, kind: "read", ref: { structure: "array", name: "nums", index }, vars });
const SPUN = [40, 47, 55, 63, 71, 84, 96, 5, 12, 18, 23, 31];
const state = (s: Partial<VaultState>): VaultState => ({ lo: null, mid: null, hi: null, opened: [], reading: null, found: null, ...s });
const kinds = (items: ReturnType<typeof rowLayout>) => items.map((item) => item.kind === "chest" ? item.index : item.kind === "seam" ? "|" : `${item.live ? "live" : "chalked"} ${item.from}-${item.to}`);

test("the seam is the one drop, and it is only revealed once both chests beside it are open", () => {
  assert.equal(seamAfter(SPUN), 6);
  assert.equal(seamAfter([1, 2, 3]), -1);
  assert.equal(revealedSeam(SPUN, [6]), -1);
  assert.equal(revealedSeam(SPUN, [7, 0]), -1);
  assert.equal(revealedSeam(SPUN, [6, 7]), 6);
  assert.equal(revealedSeam([1, 2, 3], [0, 1, 2]), -1);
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
  const s3 = vaultStateAt(events, 3, 12, 8);
  assert.deepEqual(s3.opened, [5, 0], "re-reading chest 5 is free");
  assert.equal(s3.reading, 5);
  assert.equal(s3.found, null);
  const s4 = vaultStateAt(events, 4, 12, 8);
  assert.deepEqual([s4.lo, s4.mid, s4.hi, s4.reading], [6, 5, 11, null]);
  assert.equal(stillPossible(s4, 12), 6);
  assert.equal(isChalked(s4, 5), true);
  assert.equal(isChalked(s4, 6), false);
  const end = vaultStateAt(events, 6, 12, 8);
  assert.equal(end.found, 8);
  assert.equal(vaultStateAt(events, 6, 12, "left").found, null, "a word answer marks no chest");
  assert.equal(vaultStateAt([{ i: 0, kind: "line", vars: { lo: 0, hi: 99 } }], 0, 12).hi, null, "out-of-range values show no lantern");
});

test("a small vault draws every chest, with the seam only after both neighbours are opened", () => {
  assert.deepEqual(kinds(rowLayout(SPUN, null)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(kinds(rowLayout(SPUN, state({ lo: 6, hi: 11, opened: [5, 0, 6] }))), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(kinds(rowLayout(SPUN, state({ lo: 6, hi: 11, opened: [6, 7] }))), [0, 1, 2, 3, 4, 5, 6, "|", 7, 8, 9, 10, 11]);
});

test("a big vault shows the lanterns' neighbourhoods and squashes the rest", () => {
  const big = Array.from({ length: 1000 }, (_, i) => i * 2);
  assert.deepEqual(kinds(rowLayout(big, null)), [0, 1, 2, "live 3-996", 997, 998, 999]);
  const mid = rowLayout(big, state({ lo: 500, mid: 749, hi: 999, opened: [499, 500, 749] }));
  assert.deepEqual(kinds(mid), ["chalked 0-498", 499, 500, 501, "live 502-747", 748, 749, 750, "live 751-997", 998, 999]);
  const narrow = rowLayout(big, state({ lo: 810, mid: 812, hi: 815, opened: [499, 812] }));
  assert.deepEqual(kinds(narrow), ["chalked 0-498", 499, "chalked 500-808", 809, 810, 811, 812, 813, 814, 815, 816, "chalked 817-999"]);
});

test("descriptions say what the row shows", () => {
  assert.equal(describeVault(12, 18, null, 10), "Vault of 12 chests, all closed. Find #18. 10 lockpicks.");
  const text = describeVault(12, 18, state({ lo: 6, mid: 8, hi: 11, opened: [5, 0, 8], reading: 8 }), 10);
  assert.match(text, /Lanterns: lo 6, mid 8, hi 11\. 3 of 10 lockpicks used\. 6 still possible\./);
});
