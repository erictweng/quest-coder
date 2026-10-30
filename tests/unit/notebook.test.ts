import assert from "node:assert/strict";
import { test } from "node:test";
import { clampNotebookRect, defaultNotebookRect, keyNudge, layoutToRect, NOTEBOOK_DEFAULT_W, NOTEBOOK_GRAB, NOTEBOOK_MIN_H, NOTEBOOK_MIN_W, NOTEBOOK_WIDE_W, rectToLayout } from "../../lib/notebook-layout.ts";
import { emptyProgress, mergeClientProgress, MAX_NOTE_CHARS, normalizeClientProgress, normalizeNotebookLayout } from "../../lib/progress.ts";

test("the notebook can't shrink below the minimum or grow past the screen", () => {
  assert.deepEqual(clampNotebookRect({ x: 100, y: 100, w: 50, h: 40 }, 1920, 1080), { x: 100, y: 100, w: NOTEBOOK_MIN_W, h: NOTEBOOK_MIN_H });
  const huge = clampNotebookRect({ x: 0, y: 0, w: 5000, h: 5000 }, 1366, 768);
  assert.equal(huge.w, 1366);
  assert.equal(huge.h, 768);
});

test("part of the binding always stays on screen so it can be dragged back", () => {
  const left = clampNotebookRect({ x: -5000, y: -300, w: 400, h: 400 }, 1920, 1080);
  assert.equal(left.x + left.w, NOTEBOOK_GRAB);
  assert.equal(left.y, 0);
  const right = clampNotebookRect({ x: 5000, y: 5000, w: 400, h: 400 }, 1920, 1080);
  assert.equal(right.x, 1920 - NOTEBOOK_GRAB);
  assert.ok(right.y <= 1080 - 44);
});

test("layouts sync as fractions: the same relative spot on a smaller screen", () => {
  const big = { x: 1300, y: 100, w: 576, h: 756 };
  const layout = rectToLayout(big, 1920, 1080);
  assert.deepEqual(layout, { x: 0.6771, y: 0.0926, w: 0.3, h: 0.7 });
  const laptop = layoutToRect(layout, 1366, 768);
  assert.deepEqual(laptop, { x: 925, y: 71, w: 410, h: 538 });
  // A layout saved on a laptop still respects the minimum on a phone-sized window.
  assert.equal(layoutToRect({ x: 0.5, y: 0.1, w: 0.1, h: 0.1 }, 800, 600).w, NOTEBOOK_MIN_W);
});

test("no saved layout opens on the right, fully on screen", () => {
  const rect = defaultNotebookRect(1920, 1080);
  assert.ok(rect.x + rect.w <= 1920 && rect.x > 960);
  assert.ok(rect.y >= 0 && rect.y + rect.h <= 1080);
});

test("a quest with a playground opens wide enough for the two-page spread; a saved layout still wins", () => {
  const wide = defaultNotebookRect(1440, 900, true);
  assert.equal(wide.w, NOTEBOOK_WIDE_W);
  assert.ok(wide.x >= 0 && wide.x + wide.w <= 1440);
  assert.equal(defaultNotebookRect(1440, 900).w, NOTEBOOK_DEFAULT_W);
  // Never wider than the window (12px margin each side).
  assert.equal(defaultNotebookRect(900, 700, true).w, 876);
  assert.deepEqual(layoutToRect(undefined, 1440, 900, true), wide);
  const saved = { x: 0.5, y: 0.1, w: 0.3, h: 0.6 };
  assert.deepEqual(layoutToRect(saved, 1440, 900, true), layoutToRect(saved, 1440, 900));
});

test("arrow keys move and resize; other keys are ignored", () => {
  const rect = { x: 100, y: 100, w: 400, h: 400 };
  assert.deepEqual(keyNudge(rect, "ArrowRight", false, "move"), { x: 116, y: 100, w: 400, h: 400 });
  assert.deepEqual(keyNudge(rect, "ArrowUp", true, "resize"), { x: 100, y: 100, w: 400, h: 336 });
  assert.equal(keyNudge(rect, "Enter", false, "move"), null);
});

test("notes merge with per-quest revisions, like code drafts", () => {
  const start = emptyProgress();
  const saved = mergeClientProgress(start, { notes: { q1: "base case first" }, notesVersions: { q1: 0 } });
  assert.equal(saved.notes.q1, "base case first");
  assert.equal(saved.notesVersions.q1, 1);
  assert.equal(saved.version, 1);
  const stale = mergeClientProgress(saved, { notes: { q1: "old device" }, notesVersions: { q1: 0 } });
  assert.equal(stale.notes.q1, "base case first");
  assert.equal(stale.version, 1);
  const same = mergeClientProgress(saved, { notes: { q1: "base case first" }, notesVersions: { q1: 1 } });
  assert.equal(same.version, 1, "an unchanged note doesn't bump the version (no save loop)");
});

test("oversized notes and invalid layouts are dropped", () => {
  const client = normalizeClientProgress({ notes: { q1: "x".repeat(MAX_NOTE_CHARS + 1), q2: "ok" }, notebookLayout: { x: 2, y: 0, w: 0.3, h: 0.5 } });
  assert.deepEqual(client.notes, { q2: "ok" });
  assert.equal(client.notebookLayout, undefined);
  assert.deepEqual(normalizeNotebookLayout({ x: 0.123456, y: 0.1, w: 0.3, h: 0.7 }), { x: 0.1235, y: 0.1, w: 0.3, h: 0.7 });
  const moved = mergeClientProgress(emptyProgress(), { notebookLayout: { x: 0.6, y: 0.1, w: 0.3, h: 0.7 } });
  assert.deepEqual(moved.notebookLayout, { x: 0.6, y: 0.1, w: 0.3, h: 0.7 });
  assert.equal(mergeClientProgress(moved, { notebookLayout: { x: 0.6, y: 0.1, w: 0.3, h: 0.7 } }).version, moved.version);
});
