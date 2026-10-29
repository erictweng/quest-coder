/**
 * Two Sum playground (LeetCode 1, `twoSum(nums, target)`): pure state, definition-level oracle,
 * constraint check and the "Watch it" frames. The oracle tries every pair (brute force), which is
 * what the problem *asks*; the faster technique stays behind Hints.
 */
import { STEP_IDLE, isStepAction, stepReduce, type StepAction } from "./steps.ts";

export type Pair = [number, number];

export const TWO_SUM_MIN_LEN = 2;
export const TWO_SUM_MAX_LEN = 8;
/** Keeps the boxes readable; LeetCode allows ±10^9. */
export const TWO_SUM_MAX_ABS = 999;

/** Every pair i < j with nums[i] + nums[j] === target, in the order the definition tries them. */
export function twoSumPairs(nums: readonly number[], target: number): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) if (nums[i] + nums[j] === target) out.push([i, j]);
  return out;
}

/** The answer as LeetCode states it: indices of the two numbers, or null when no pair adds up. */
export function twoSumAnswer(nums: readonly number[], target: number): Pair | null {
  return twoSumPairs(nums, target)[0] ?? null;
}

export type TwoSumCheck = { kind: "ok"; pair: Pair } | { kind: "none" } | { kind: "many"; pairs: Pair[] };

/** "Only one valid answer exists": inputs with zero or several pairs can never be a test case. */
export function twoSumCheck(nums: readonly number[], target: number): TwoSumCheck {
  const pairs = twoSumPairs(nums, target);
  if (pairs.length === 0) return { kind: "none" };
  if (pairs.length > 1) return { kind: "many", pairs };
  return { kind: "ok", pair: pairs[0] };
}

export type TwoSumFrame = { i: number; j: number; sum: number; hit: boolean } | { none: true };

/** Try pairs in order until one adds up; ends on the hit, or on "none" after every pair. */
export function twoSumFrames(nums: readonly number[], target: number): TwoSumFrame[] {
  const frames: TwoSumFrame[] = [];
  for (let i = 0; i < nums.length; i++)
    for (let j = i + 1; j < nums.length; j++) {
      const sum = nums[i] + nums[j];
      const hit = sum === target;
      frames.push({ i, j, sum, hit });
      if (hit) return frames;
    }
  frames.push({ none: true });
  return frames;
}

export const samePair = (a: readonly number[], b: readonly number[]) => a.length === 2 && b.length === 2 && Math.min(a[0], a[1]) === Math.min(b[0], b[1]) && Math.max(a[0], a[1]) === Math.max(b[0], b[1]);

/** null until two indices are picked; then whether the pick is a valid answer (any order). */
export function twoSumVerdict(nums: readonly number[], target: number, picks: readonly number[]): boolean | null {
  if (picks.length !== 2) return null;
  return twoSumPairs(nums, target).some((pair) => samePair(pair, picks));
}

export type TwoSumState = { nums: number[]; target: number; picks: number[]; revealed: boolean; step: number; playing: boolean };

/** LeetCode Example 1. */
export const TWO_SUM_DEFAULT: TwoSumState = { nums: [2, 7, 11, 15], target: 9, picks: [], revealed: false, ...STEP_IDLE };

export type TwoSumAction =
  | StepAction
  | { type: "set-num"; index: number; value: number }
  | { type: "set-target"; value: number }
  | { type: "add"; value: number }
  | { type: "remove" }
  | { type: "random"; rng?: () => number }
  | { type: "pick"; index: number }
  | { type: "reveal" };

export const clampValue = (value: number) => Math.max(-TWO_SUM_MAX_ABS, Math.min(TWO_SUM_MAX_ABS, Math.trunc(value)));

/** Any edit to the input covers the answer again and rewinds the step player. */
const edited = (state: TwoSumState, patch: Partial<TwoSumState>): TwoSumState => ({ ...state, ...patch, picks: [], revealed: false, ...STEP_IDLE });

const randInt = (rng: () => number, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

/** A random input with exactly one valid pair (what LeetCode guarantees). */
export function randomTwoSum(rng: () => number = Math.random): { nums: number[]; target: number } {
  for (let attempt = 0; attempt < 500; attempt++) {
    const nums = Array.from({ length: randInt(rng, 4, 7) }, () => randInt(rng, -4, 18));
    const i = randInt(rng, 0, nums.length - 1);
    let j = randInt(rng, 0, nums.length - 2);
    if (j >= i) j += 1;
    const target = nums[i] + nums[j];
    if (twoSumPairs(nums, target).length === 1) return { nums, target };
  }
  return { nums: [...TWO_SUM_DEFAULT.nums], target: TWO_SUM_DEFAULT.target };
}

export function twoSumReduce(state: TwoSumState, action: TwoSumAction): TwoSumState {
  if (isStepAction(action)) {
    const total = twoSumFrames(state.nums, state.target).length;
    return { ...state, ...stepReduce(state, action, total) };
  }
  switch (action.type) {
    case "set-num": {
      if (action.index < 0 || action.index >= state.nums.length) return state;
      const value = clampValue(action.value);
      if (state.nums[action.index] === value) return state;
      const nums = state.nums.slice();
      nums[action.index] = value;
      return edited(state, { nums });
    }
    case "set-target": {
      const value = clampValue(action.value);
      return value === state.target ? state : edited(state, { target: value });
    }
    case "add":
      return state.nums.length >= TWO_SUM_MAX_LEN ? state : edited(state, { nums: [...state.nums, clampValue(action.value)] });
    case "remove":
      return state.nums.length <= TWO_SUM_MIN_LEN ? state : edited(state, { nums: state.nums.slice(0, -1) });
    case "random":
      return edited(state, randomTwoSum(action.rng));
    case "pick": {
      if (action.index < 0 || action.index >= state.nums.length) return state;
      // Tapping a picked tag drops it; a third pick replaces the oldest. The same element can't be used twice.
      let picks = state.picks.includes(action.index) ? state.picks.filter((i) => i !== action.index) : [...state.picks, action.index];
      if (picks.length > 2) picks = picks.slice(-2);
      return { ...state, picks, revealed: false };
    }
    case "reveal":
      return state.revealed ? state : { ...state, revealed: true };
  }
}
