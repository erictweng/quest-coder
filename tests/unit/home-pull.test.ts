import assert from "node:assert/strict";
import { test } from "node:test";
import { PEEK, boardLayout, closedRolled, easeOut, fallAt, fallSeconds, loaderDone, pullState, settleTo, thudAt } from "../../lib/home-pull.ts";
import { ROLL_MAX, ROLL_MIN } from "../../lib/world-map.ts";

const MAP_H = 740;

test("closed = only the strip hangs below a thick roll; open = thin roll, no shift", () => {
  const max = closedRolled(MAP_H);
  // visible paper below the roll = mapH - rolled - rollH
  const closed = pullState(max, MAP_H);
  assert.equal(closed.progress, 1);
  assert.equal(closed.rollH, ROLL_MAX);
  assert.equal(MAP_H - max - closed.rollH, PEEK);
  const open = pullState(0, MAP_H);
  assert.deepEqual([open.progress, open.rollH, open.camShift], [0, ROLL_MIN, 0]);
  assert.ok(closed.camShift > MAP_H / 2 - PEEK, "closed: the camera's centre (you) lands in the strip");
  assert.equal(pullState(-5, MAP_H).progress, 0, "the landing stretch never goes past open");
});

test("let go: past a third opens, less rolls back; an open map winds away once pushed a third up", () => {
  const max = closedRolled(MAP_H);
  const at = (openedShare: number) => max * (1 - openedShare);
  assert.equal(settleTo(at(0.2), MAP_H, false), "closed");
  assert.equal(settleTo(at(0.4), MAP_H, false), "open");
  assert.equal(settleTo(at(0.8), MAP_H, true), "open");
  assert.equal(settleTo(at(0.5), MAP_H, true), "closed");
});

test("the fall accelerates (gravity) and shorter falls take less time; winding up eases in", () => {
  assert.equal(fallAt(0.5), 0.25, "half the time covers a quarter of the way");
  assert.ok(fallAt(1) - fallAt(0.9) > fallAt(0.1) - fallAt(0), "fastest at the end");
  assert.equal(fallSeconds(400, 400), 0.8);
  assert.equal(fallSeconds(100, 400), 0.4, "a quarter of the height takes half the time");
  assert.equal(fallSeconds(0, 400), 0.12);
  assert.ok(easeOut(0.5) > 0.5);
  assert.deepEqual(thudAt(0), { rolled: -0, shake: -2 });
  assert.equal(thudAt(0.5).rolled, -5);
  assert.equal(thudAt(1).shake, 0);
});

test("the bulletin starts under the strip and the page is just long enough to scroll it into view", () => {
  const { boardTop, scrollHeight } = boardLayout({ viewportH: 900, navH: 120, tabBar: 0, bulletinH: 2000, gap: 14 });
  assert.ok(boardTop > ROLL_MAX + PEEK - 20 && boardTop < ROLL_MAX + PEEK);
  assert.equal(scrollHeight, 900 + 2000 - (900 - 116 - boardTop - 14));
  assert.equal(boardLayout({ viewportH: 900, navH: 120, tabBar: 0, bulletinH: 100, gap: 14 }).scrollHeight, 900, "short board: no scroll");
});

test("loading screen: at least 0.6 s, at most 4 s", () => {
  assert.equal(loaderDone(300, true), false);
  assert.equal(loaderDone(700, true), true);
  assert.equal(loaderDone(3_000, false), false);
  assert.equal(loaderDone(4_000, false), true);
});
