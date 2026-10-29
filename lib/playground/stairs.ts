/**
 * Climbing Stairs playground (LeetCode 70, `climbStairs(n)`): pure state, the definition-level
 * oracle (list every distinct way of 1- and 2-step hops that lands exactly on step n), the hand
 * climb (hop, too far, new way vs already found) and the "Watch it" frames.
 */
import { STEP_IDLE, isStepAction, stepReduce, type StepAction } from "./steps.ts";

export type Hop = 1 | 2;
export const HOPS: readonly Hop[] = [1, 2];
/** The playground stops at 8 so every way fits on screen (34 ways); LeetCode's n goes to 45. */
export const STAIRS_MAX_N = 8;
export const STAIRS_MIN_N = 1;

/** Every distinct way to climb n steps, in order (1-hops tried before 2-hops). */
export function stairPaths(n: number): Hop[][] {
  const out: Hop[][] = [];
  const path: Hop[] = [];
  const go = (at: number) => {
    if (at === n) {
      out.push(path.slice());
      return;
    }
    for (const hop of HOPS)
      if (at + hop <= n) {
        path.push(hop);
        go(at + hop);
        path.pop();
      }
  };
  if (n >= 0) go(0);
  return out;
}

/** The answer: how many distinct ways (counted by listing them, which is what the question asks). */
export function countWays(n: number): number {
  return stairPaths(n).length;
}

export const wayKey = (path: readonly number[]) => path.join("+");
export const wayText = (path: readonly number[]) => path.join(" + ");

export type StairsToast =
  | { kind: "none" }
  | { kind: "too-far"; top: number }
  | { kind: "new"; way: Hop[] }
  | { kind: "again"; way: Hop[] };

export type StairsState = {
  n: number;
  /** Where the climber stands (0 = bottom). */
  pos: number;
  /** Hops of the current hand climb. */
  path: Hop[];
  /** Distinct ways found by hand, in the order found. */
  found: Hop[][];
  /** Index in `found` of the way just reached (new or repeated), -1 for none. */
  fresh: number;
  toast: StairsToast;
  guess: string;
  revealed: boolean;
  step: number;
  playing: boolean;
};

const CLIMB_IDLE = { pos: 0, path: [] as Hop[], found: [] as Hop[][], fresh: -1, toast: { kind: "none" } as StairsToast };

/** LeetCode Example 2: n = 3. Example 1 (n = 2) has only two ways and a 2-step climb, too small to explore by hand. */
export const STAIRS_DEFAULT: StairsState = { n: 3, ...CLIMB_IDLE, guess: "", revealed: false, ...STEP_IDLE };

export type StairsAction =
  | StepAction
  | { type: "set-n"; n: number }
  /** Can the climber take this hop? Too far shows a toast instead (no movement). */
  | { type: "hop-blocked"; hop: Hop }
  /** The climber landed after a hop (dispatched when the hop animation ends). */
  | { type: "land"; hop: Hop }
  | { type: "climb-reset" }
  | { type: "guess"; value: string }
  | { type: "reveal" };

export const clampN = (n: number) => Math.max(STAIRS_MIN_N, Math.min(STAIRS_MAX_N, Math.round(n)));

/** True when the hop would land past the top. */
export const tooFar = (state: Pick<StairsState, "n" | "pos">, hop: Hop) => state.pos + hop > state.n;

export function stairsReduce(state: StairsState, action: StairsAction): StairsState {
  if (isStepAction(action)) return { ...state, ...stepReduce(state, action, countWays(state.n) + 1) };
  switch (action.type) {
    case "set-n": {
      const n = clampN(action.n);
      return n === state.n ? state : { ...state, n, ...CLIMB_IDLE, revealed: false, ...STEP_IDLE };
    }
    case "hop-blocked":
      return { ...state, toast: { kind: "too-far", top: state.n }, fresh: -1 };
    case "land": {
      if (tooFar(state, action.hop)) return { ...state, toast: { kind: "too-far", top: state.n }, fresh: -1 };
      const pos = state.pos + action.hop;
      const path = [...state.path, action.hop];
      if (pos < state.n) return { ...state, pos, path, toast: { kind: "none" }, fresh: -1 };
      const index = state.found.findIndex((way) => wayKey(way) === wayKey(path));
      if (index >= 0) return { ...state, pos, path, toast: { kind: "again", way: path }, fresh: index };
      return { ...state, pos, path, found: [...state.found, path], toast: { kind: "new", way: path }, fresh: state.found.length };
    }
    case "climb-reset":
      return { ...state, pos: 0, path: [] };
    case "guess": {
      const guess = action.value.replace(/[^0-9]/g, "").slice(0, 2);
      return guess === state.guess ? state : { ...state, guess, revealed: false };
    }
    case "reveal":
      return state.revealed ? state : { ...state, revealed: true };
  }
}

export function toastText(toast: StairsToast): string {
  switch (toast.kind) {
    case "none":
      return "";
    case "too-far":
      return `⛔ Too far: the top is step ${toast.top}. You can't climb past it.`;
    case "new":
      return `🚩 New way found: ${wayText(toast.way)}`;
    case "again":
      return `↺ Already found that one (${wayText(toast.way)}). Try a different order.`;
  }
}

/** Geometry of the staircase drawing (SVG user units). Step i's tread centre is (X(i), Y(i)). */
export function stairGeometry(n: number) {
  const W = 560;
  const H = Math.max(270, 120 + n * 30);
  const pad = 18;
  const sw = (W - 2 * pad) / (n + 1);
  const sh = Math.min(34, (H - 130) / Math.max(n, 1));
  return { W, H, pad, sw, sh, X: (i: number) => pad + i * sw + sw / 2, Y: (i: number) => H - pad - i * sh };
}

/** Height of a hop's arc above the higher of its two treads. */
export const hopLift = (hop: Hop) => (hop === 1 ? 36 : 60);

/**
 * Climber position t ∈ [0,1] into a hop: x moves evenly, y follows a quadratic arc through the peak,
 * so the climber rises fast, hangs, and falls faster (gravity) before the landing squash.
 */
export function hopPoint(from: [number, number], to: [number, number], peak: number, t: number): [number, number] {
  const u = Math.max(0, Math.min(1, t));
  const x = from[0] + (to[0] - from[0]) * u;
  const y = (1 - u) * (1 - u) * from[1] + 2 * (1 - u) * u * peak + u * u * to[1];
  return [x, y];
}
