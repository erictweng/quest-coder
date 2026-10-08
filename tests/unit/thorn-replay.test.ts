import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { THORN_WINDOW, marksFrom, thornStateAt } from "../../lib/thorn-replay.ts";
import type { ReplayCase } from "../../lib/game-types.ts";

/** Real runner recordings of Mallow's quest (scratch record_thorns.py): reference dp, a memo dict, a wrong max(), naive recursion. */
const fx: Record<string, ReplayCase> = JSON.parse(readFileSync("tests/unit/fixtures/thorn-replay.json", "utf8"));
const at = (name: string, cursor: number) => thornStateAt(fx[name], fx[name].events, cursor)!;
const end = (name: string) => at(name, fx[name].events.length - 1);

test("reference: chalk marks are the player's dp at each cursor, ending on the landing's 6", () => {
  const seen = fx.reference.events.map((_, i) => at("reference", i).marks.join());
  assert.equal(seen[0], ",,,");
  assert.ok(seen.includes("0,0,0,0"));
  assert.ok(seen.includes("0,0,4,0"));
  const last = end("reference");
  assert.equal(last.marks.join(), "0,0,4,6");
  assert.equal(last.markName, "dp");
  assert.deepEqual(last.outcome, { kind: "passed", text: "Return 6: the fewest pricks to reach the landing." });
  const wrote = fx.reference.events.map((_, i) => at("reference", i)).find((s) => s.changed === 3)!;
  assert.equal(wrote.caption, "Your code chalked dp[3] = 6 on the landing.");
});

test("a memo dict is drawn by position, as written (keys arrive as JSON strings)", () => {
  const last = end("memo");
  assert.equal(last.markName, "memo");
  assert.deepEqual(last.marks, [null, null, 4, 6]);
  assert.deepEqual(marksFrom({ memo: { "2": 4, "x": 1, "9": 3 } }, 3)!.marks, [null, null, 4, null]);
  assert.equal(marksFrom({ a: 1, b: 2 }, 3), null);
});

test("wrong code is drawn as it wrote it, and the caption compares with the runner's expected value", () => {
  const last = end("wrong");
  assert.equal(last.marks.join(), "0,0,9,11");
  assert.equal(last.outcome?.kind, "wrong");
  assert.match(last.caption, /Returned 11, but the cheapest climb costs 6\./);
});

test("naive recursion: the call budget stop is shown with the repeated call, and long staircases are windowed", () => {
  const last = end("naive_big");
  assert.equal(last.outcome?.kind, "repeated");
  assert.match(last.caption, /reach\(1\) was worked out 1,540 times/);
  assert.equal(last.markName, null);
  assert.equal(last.window[1] - last.window[0] + 1, THORN_WINDOW);
  assert.ok(last.window[0] >= 0 && last.window[1] <= 30);
});

test("no cost argument, no scene (other quests keep the generic replay)", () => {
  assert.equal(thornStateAt({ ...fx.reference, arguments: { n: 4 } }, fx.reference.events, 0), null);
});
