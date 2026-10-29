/**
 * Number of Islands playground (LeetCode 200, `numIslands(grid)`): pure state, the definition-level
 * scan (left→right, top→bottom; unclaimed land starts a new island that spreads to land touching it
 * up / down / left / right) and the "Watch it" frames. Diagonal neighbours stay separate.
 */
import { STEP_IDLE, isStepAction, stepReduce, type StepAction } from "./steps.ts";

export type Grid = (0 | 1)[][];
/** One claimed cell: row, column, and its BFS distance from the island's first cell (drives the flood colour). */
export type IslandCell = [row: number, col: number, dist: number];
export type Island = { start: [number, number]; cells: IslandCell[] };

export const ISLANDS_MIN = 1;
export const ISLANDS_MAX = 8;

/** LeetCode's grid of "1"/"0" strings → 0/1 numbers. Accepts row strings ("11010") or string arrays. */
export function parseGrid(rows: readonly (string | readonly string[])[]): Grid {
  return rows.map((row) => Array.from(row).map((cell) => (cell === "1" ? 1 : 0)));
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Every island in scan order, each with its cells in flood (BFS) order. */
export function islandsScan(grid: Grid): Island[] {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const seen = grid.map((row) => row.map(() => false));
  const islands: Island[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 1 || seen[r][c]) continue;
      seen[r][c] = true;
      const cells: IslandCell[] = [];
      const queue: IslandCell[] = [[r, c, 0]];
      for (let head = 0; head < queue.length; head++) {
        const [a, b, d] = queue[head];
        cells.push([a, b, d]);
        for (const [da, db] of DIRS) {
          const x = a + da;
          const y = b + db;
          if (x >= 0 && y >= 0 && x < rows && y < cols && grid[x][y] === 1 && !seen[x][y]) {
            seen[x][y] = true;
            queue.push([x, y, d + 1]);
          }
        }
      }
      islands.push({ start: [r, c], cells });
    }
  return islands;
}

/** The answer: how many islands. */
export function countIslands(grid: Grid): number {
  return islandsScan(grid).length;
}

/** One frame per island found, then a final "scan finished" frame. */
export function islandsFrameCount(grid: Grid): number {
  return islandsScan(grid).length + 1;
}

export type IslandsView = {
  /** owner[r][c] = { island index, flood distance } for coloured cells, else null. */
  owner: ({ island: number; dist: number } | null)[][];
  /** Cells with a flat index <= scannedTo have been passed by the scan (-1 = none). */
  scannedTo: number;
  /** The island being announced on this frame, if any. */
  current: number | null;
};

/** What the map shows for a given step (-1 = idle) and reveal state. */
export function islandsView(grid: Grid, step: number, revealed: boolean): IslandsView {
  const islands = islandsScan(grid);
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const shown = step < 0 ? (revealed ? islands.length : 0) : Math.min(step + 1, islands.length);
  const owner: IslandsView["owner"] = grid.map((row) => row.map(() => null));
  islands.slice(0, shown).forEach((island, index) => island.cells.forEach(([r, c, dist]) => (owner[r][c] = { island: index, dist })));
  const current = step >= 0 && step < islands.length ? step : null;
  const scannedTo = step < 0 ? (revealed ? rows * cols : -1) : current !== null ? islands[current].start[0] * cols + islands[current].start[1] : rows * cols;
  return { owner, scannedTo, current };
}

export type IslandsState = { grid: Grid; guess: string; revealed: boolean; step: number; playing: boolean };

/** LeetCode Example 1 (answer 1). */
export const ISLANDS_EXAMPLE_1 = ["11110", "11010", "11000", "00000"];
/** LeetCode Example 2 (answer 3). */
export const ISLANDS_EXAMPLE_2 = ["11000", "11000", "00100", "00011"];

export const ISLANDS_DEFAULT: IslandsState = { grid: parseGrid(ISLANDS_EXAMPLE_1), guess: "", revealed: false, ...STEP_IDLE };

export type IslandsAction =
  | StepAction
  | { type: "toggle"; row: number; col: number }
  | { type: "rows"; delta: 1 | -1 }
  | { type: "cols"; delta: 1 | -1 }
  | { type: "random"; rng?: () => number }
  | { type: "flood-all" }
  | { type: "guess"; value: string }
  | { type: "reveal" };

const edited = (state: IslandsState, grid: Grid): IslandsState => ({ ...state, grid, revealed: false, ...STEP_IDLE });

/** Keeps only digits (up to two): the guess is a count. */
export const cleanGuess = (value: string) => value.replace(/[^0-9]/g, "").slice(0, 2);

export function islandsReduce(state: IslandsState, action: IslandsAction): IslandsState {
  if (isStepAction(action)) return { ...state, ...stepReduce(state, action, islandsFrameCount(state.grid)) };
  const { grid } = state;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  switch (action.type) {
    case "toggle": {
      if (action.row < 0 || action.row >= rows || action.col < 0 || action.col >= cols) return state;
      return edited(state, grid.map((row, r) => (r === action.row ? row.map((cell, c) => (c === action.col ? (cell ? 0 : 1) : cell)) : row.slice())));
    }
    case "rows": {
      const next = rows + action.delta;
      if (next < ISLANDS_MIN || next > ISLANDS_MAX) return state;
      return edited(state, action.delta > 0 ? [...grid.map((row) => row.slice()), Array<0 | 1>(cols).fill(0)] : grid.slice(0, -1).map((row) => row.slice()));
    }
    case "cols": {
      const next = cols + action.delta;
      if (next < ISLANDS_MIN || next > ISLANDS_MAX) return state;
      return edited(state, grid.map((row) => (action.delta > 0 ? [...row, 0 as const] : row.slice(0, -1))));
    }
    case "random": {
      const rng = action.rng ?? Math.random;
      const r = 4 + Math.floor(rng() * 3);
      const c = 5 + Math.floor(rng() * 3);
      return edited(state, Array.from({ length: r }, () => Array.from({ length: c }, () => (rng() < 0.42 ? 1 : 0) as 0 | 1)));
    }
    case "flood-all":
      return edited(state, grid.map((row) => row.map(() => 0 as const)));
    case "guess": {
      const guess = cleanGuess(action.value);
      return guess === state.guess ? state : { ...state, guess, revealed: false };
    }
    case "reveal":
      return state.revealed ? state : { ...state, revealed: true };
  }
}
