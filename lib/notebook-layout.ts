/**
 * Geometry for the floating Quest Notebook.
 *
 * The saved layout is fractions of the screen (synced across devices); on each device it becomes a
 * pixel rectangle and is clamped so the notebook stays usable: never smaller than MIN_W × MIN_H, never
 * larger than the screen, and at least GRAB px of the leather binding always on screen so it can be
 * dragged back.
 */
import type { NotebookLayout } from "./progress";

export const NOTEBOOK_MIN_W = 320;
export const NOTEBOOK_MIN_H = 280;
export const NOTEBOOK_GRAB = 48;
export const NOTEBOOK_BINDING_H = 44;
export const NOTEBOOK_KEY_STEP = 16;
export const NOTEBOOK_KEY_STEP_BIG = 64;

export type Rect = { x: number; y: number; w: number; h: number };

/** Default width; `wide` (a quest with a playground) opens as a two-page spread instead. */
export const NOTEBOOK_DEFAULT_W = 736;
export const NOTEBOOK_WIDE_W = 1120;

export function defaultNotebookRect(vw: number, vh: number, wide = false): Rect {
  const w = Math.min(wide ? NOTEBOOK_WIDE_W : NOTEBOOK_DEFAULT_W, vw - 24);
  const h = Math.min(Math.round(vh * 0.78), 760);
  return clampNotebookRect({ x: vw - w - 20, y: Math.max(12, vh - h - 88), w, h }, vw, vh);
}

export function clampNotebookRect(rect: Rect, vw: number, vh: number): Rect {
  const w = Math.round(Math.min(Math.max(rect.w, Math.min(NOTEBOOK_MIN_W, vw)), vw));
  const h = Math.round(Math.min(Math.max(rect.h, Math.min(NOTEBOOK_MIN_H, vh)), vh));
  const x = Math.round(Math.min(Math.max(rect.x, NOTEBOOK_GRAB - w), vw - NOTEBOOK_GRAB));
  const y = Math.round(Math.min(Math.max(rect.y, 0), vh - NOTEBOOK_BINDING_H));
  return { x, y, w, h };
}

/** A saved layout always wins; `wide` only changes the size used when nothing is saved. */
export function layoutToRect(layout: NotebookLayout | undefined, vw: number, vh: number, wide = false): Rect {
  if (!layout) return defaultNotebookRect(vw, vh, wide);
  return clampNotebookRect({ x: layout.x * vw, y: layout.y * vh, w: layout.w * vw, h: layout.h * vh }, vw, vh);
}

export function rectToLayout(rect: Rect, vw: number, vh: number): NotebookLayout {
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  return {
    x: round(clamp(rect.x / vw, -1, 1)),
    y: round(clamp(rect.y / vh, 0, 1)),
    w: round(clamp(rect.w / vw, 0.0001, 1)),
    h: round(clamp(rect.h / vh, 0.0001, 1))
  };
}

/** Arrow-key move (binding) or resize (dog-ear). Returns null for keys it doesn't handle. */
export function keyNudge(rect: Rect, key: string, big: boolean, mode: "move" | "resize"): Rect | null {
  const step = big ? NOTEBOOK_KEY_STEP_BIG : NOTEBOOK_KEY_STEP;
  const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
  const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
  if (!dx && !dy) return null;
  return mode === "move" ? { ...rect, x: rect.x + dx, y: rect.y + dy } : { ...rect, w: rect.w + dx, h: rect.h + dy };
}
