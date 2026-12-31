/**
 * Mallow's thorn steps (Forest · LC 746) as a replay of the PLAYER's run: the costs come from the replayed case's
 * arguments, and the chalk marks are exactly what the player's code held in a tracked list/dict (`dp` or `memo`)
 * at the cursor. Nothing is recomputed: a wrong mark is drawn as written, and the outcome comes from the runner.
 * Codes that keep no marks list (two variables, a loop with prev/curr) get no chalk; the generic trace still plays.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";
import { pythonText } from "./python-value.ts";

export const THORN_QUEST_ID = "patience-mallow-thorns";
export const THORN_WINDOW = 12;
const MARK_NAMES = ["dp", "memo"] as const;

export type ThornState = {
  cost: number[];
  /** The player's mark per position 0..n (n = the landing), null where nothing is written yet. */
  marks: (number | null)[];
  markName: string | null;
  /** Position written at exactly this cursor (the newest chalk), if any. */
  changed: number | null;
  /** The loop/recursion position the code is on (`i`), if it has one. */
  at: number | null;
  /** First and last position shown (long staircases are windowed). */
  window: [number, number];
  outcome: { kind: "passed" | "wrong" | "repeated" | "crash"; text: string } | null;
  caption: string;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Marks from one event's tracked variables: a list (dp[k]) or a dict keyed by position (memo[k]). */
export function marksFrom(vars: Record<string, unknown> | undefined, n: number): { name: string; marks: (number | null)[] } | null {
  if (!vars) return null;
  for (const name of MARK_NAMES) {
    const value = vars[name];
    const marks: (number | null)[] = Array(n + 1).fill(null);
    if (Array.isArray(value)) {
      value.slice(0, n + 1).forEach((v, k) => { marks[k] = num(v); });
      return { name, marks };
    }
    if (value && typeof value === "object") {
      for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
        const k = Number(key);
        if (Number.isInteger(k) && k >= 0 && k <= n) marks[k] = num(v);
      }
      return { name, marks };
    }
  }
  return null;
}

export function thornCost(replay: ReplayCase | null): number[] | null {
  const cost = replay?.arguments?.cost;
  return Array.isArray(cost) && cost.length >= 2 && cost.every((c) => typeof c === "number") ? (cost as number[]) : null;
}

export function thornStateAt(replay: ReplayCase, events: TimelineEvent[], cursor: number): ThornState | null {
  const cost = thornCost(replay);
  if (!cost) return null;
  const n = cost.length;
  const upto = Math.max(0, Math.min(cursor, events.length - 1));
  let current: { name: string; marks: (number | null)[] } | null = null, previous: { name: string; marks: (number | null)[] } | null = null;
  let at: number | null = null;
  for (let e = 0; e <= upto && e < events.length; e++) {
    const found = marksFrom(events[e].vars, n);
    if (found) { previous = current; current = found; }
    const i = num(events[e].vars?.i);
    if (i !== null) at = i;
  }
  const marks = current?.marks ?? Array(n + 1).fill(null);
  let changed: number | null = null;
  // The first time the marks appear is the set-up (e.g. dp = [0] * (n + 1)), not a chalked step.
  const setUp = Boolean(current && !previous);
  if (current && previous) for (let k = 0; k <= n; k++) if (marks[k] !== null && marks[k] !== previous.marks[k]) changed = k;
  const focus = changed ?? at ?? 0;
  const start = n + 1 <= THORN_WINDOW ? 0 : Math.max(0, Math.min(n + 1 - THORN_WINDOW, focus - Math.floor(THORN_WINDOW / 2)));
  const window: [number, number] = [start, Math.min(n, start + THORN_WINDOW - 1)];
  const last = upto >= events.length - 1;
  let outcome: ThornState["outcome"] = null;
  if (last) {
    if (replay.status === "repeated_work") outcome = { kind: "repeated", text: `Stopped: too much repeated work${replay.error?.repeatedCall ? ` (${replay.error.repeatedCall} was worked out ${replay.error.repeatedCount?.toLocaleString("en-US")} times)` : ""}. Chalk each step once and reuse the mark.` };
    else if (replay.error) outcome = { kind: "crash", text: `Your code stopped: ${replay.error.message}` };
    else if (replay.passed) outcome = { kind: "passed", text: `Return ${pythonText(replay.actual)}: the fewest pricks to reach the landing.` };
    else outcome = { kind: "wrong", text: `Returned ${pythonText(replay.actual)}, but the cheapest climb costs ${pythonText(replay.expected)}.` };
  }
  const name = current?.name ?? null;
  const caption = outcome ? outcome.text
    : changed !== null && name ? `Your code chalked ${name}[${changed}] = ${marks[changed]}${changed === n ? " on the landing" : ""}.`
    : setUp && name ? `Your code set up ${name}: ${marks.filter((m) => m !== null).length} of ${n + 1} positions marked.`
    : name ? `Your ${name} so far: ${marks.filter((m) => m !== null).length} of ${n + 1} positions chalked.`
    : `cost has ${n} steps; your code keeps no dp or memo marks to draw yet.`;
  return { cost, marks, markName: name, changed, at, window, outcome, caption };
}
