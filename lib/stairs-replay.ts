/**
 * Turns a Climbing Stairs replay timeline into what the castle staircase shows at one cursor position.
 *
 * Everything here comes from the recorded run: step counts are the values the player's code actually
 * held or returned, never recomputed answers. The true route counts (`ways`) are used only to mark the
 * first step where the code went wrong, so the animation "fails where the code fails".
 *
 * Line events carry variables as they were *before* that line ran (Python's tracer), so a value
 * written by line k shows up on the next event.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";

export const STAIRS_MAX_VISIBLE = 12;

export type StairJump = { to: number; oneFrom: number; oneValue: number; twoFrom: number; twoValue: number; sum: number };
export type StairsOutcome =
  | { kind: "passed"; actual: unknown }
  | { kind: "wrong"; actual: unknown; expected: unknown }
  | { kind: "crash"; message: string; line?: number }
  | { kind: "stuck"; message: string };
export type StairsMode = "loop" | "scroll" | "recursion" | "pouch" | "unknown";

export type StairsModel = {
  mode: StairsMode;
  top: number;
  /** Route count written on each step so far (null = not computed yet). */
  steps: Array<number | null>;
  /** First step whose written value is not the true route count. */
  firstWrong: number | null;
  knight: number;
  /** Other knights standing on steps: open recursive calls (the knight "splits"). */
  ghosts: number[];
  pouch: { a: number; b: number; names: [string, string] } | null;
  /** The step computed at exactly this cursor position, with the two counts that made it. */
  jump: StairJump | null;
  calls: number;
  /** Step the code was working on when it crashed or got stuck. */
  failedStep: number | null;
  outcome: StairsOutcome | null;
  caption: string;
  view: "stairs" | "scroll";
};

/** True route counts with 1- and 2-step moves: ways(0) = ways(1) = 1. */
export function ways(k: number): number {
  let a = 1, b = 1;
  for (let i = 2; i <= k; i += 1) [a, b] = [b, a + b];
  return k < 0 ? 0 : b;
}

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (!Number.isFinite(value)) return "∞";
  return Math.abs(value) >= 1e9 ? value.toExponential(1).replace("+", "") : String(value);
}

function pairOf(vars: Record<string, unknown> | undefined): { a: number; b: number; names: [string, string] } | null {
  if (!vars) return null;
  for (const [x, y] of [["a", "b"], ["prev", "curr"]] as const) {
    const a = num(vars[x]);
    const b = num(vars[y]);
    if (a !== null && b !== null) return { a, b, names: [x, y] };
  }
  return null;
}

const listOf = (vars: Record<string, unknown> | undefined): number[] | null => {
  for (const name of ["ways", "dp"]) {
    const value = vars?.[name];
    if (Array.isArray(value) && value.every((item) => typeof item === "number")) return value as number[];
  }
  return null;
};

function detectMode(events: TimelineEvent[], args: Record<string, unknown>): StairsMode {
  if (num(args.n) === null && num(args.a) !== null && num(args.b) !== null) return "pouch";
  const ns = new Set(events.filter((event) => event.kind === "call").map((event) => num(event.vars?.n)).filter((n) => n !== null));
  if (ns.size > 1) return "recursion";
  if (events.some((event) => listOf(event.vars))) return "scroll";
  if (events.some((event) => pairOf(event.vars))) return "loop";
  return "unknown";
}

/** For the pouch quest: the step whose two previous counts are (a, b). */
function pouchStep(a: number, b: number): number | null {
  for (let k = 2; k <= 60; k += 1) if (ways(k - 2) === a && ways(k - 1) === b) return k;
  return null;
}

export function buildStairs(replay: ReplayCase, events: TimelineEvent[], cursor: number): StairsModel {
  const args = (replay.arguments ?? {}) as Record<string, unknown>;
  const mode = detectMode(events, args);
  const end = Math.min(Math.max(cursor, 0), events.length - 1);
  const seen = events.slice(0, end + 1);
  const current = events[end];

  let top = num(args.n) ?? 0;
  let steps: Array<number | null> = [];
  let knight = 0;
  let ghosts: number[] = [];
  let pouch: StairsModel["pouch"] = null;
  let jump: StairJump | null = null;
  let calls = 0;
  let caption = "";

  const ensure = (size: number) => { while (steps.length < size) steps.push(null); };

  if (mode === "loop") {
    ensure(top + 1);
    let last: ReturnType<typeof pairOf> = null;
    let known = -1;
    seen.forEach((event, index) => {
      const pair = pairOf(event.vars);
      if (!pair) return;
      if (!last) {
        // Usual start a, b = 1, 1 is steps 0 and 1; a start of 0, 1 means "before step 0" and step 0.
        known = pair.a === 0 && pair.b === 1 ? 0 : 1;
        if (known === 1) steps[0] = pair.a;
        steps[known] = pair.b;
      } else if (pair.a !== last.a || pair.b !== last.b) {
        known += 1;
        ensure(known + 1);
        steps[known] = pair.b;
        if (index === end) jump = { to: known, oneFrom: known - 1, oneValue: last.b, twoFrom: known - 2, twoValue: last.a, sum: pair.b };
      }
      last = pair;
      pouch = pair;
    });
    knight = Math.max(known, 0);
  } else if (mode === "scroll") {
    ensure(top + 1);
    let initial: number[] | null = null;
    const written = new Set<number>([0, 1]);
    let previous: number[] | null = null;
    seen.forEach((event, index) => {
      const list = listOf(event.vars);
      if (!list) return;
      initial ??= [...list];
      const loopAt = num(event.vars?.i);
      list.forEach((value, k) => {
        if (value !== initial![k] || (loopAt !== null && loopAt > k)) {
          if (!written.has(k) && index === end && k >= 2) {
            jump = { to: k, oneFrom: k - 1, oneValue: list[k - 1], twoFrom: k - 2, twoValue: list[k - 2], sum: value };
          }
          written.add(k);
        }
      });
      ensure(list.length);
      steps = steps.map((_, k) => (written.has(k) && k < list.length ? list[k] : null));
      previous = list;
    });
    void previous;
    knight = Math.max(0, ...[...written].filter((k) => k < steps.length && steps[k] !== null));
  } else if (mode === "recursion") {
    ensure(top + 1);
    type Frame = { n: number; childValues: number[] };
    const stack: Frame[] = [];
    seen.forEach((event, index) => {
      if (event.kind === "call") {
        const n = num(event.vars?.n);
        if (n === null) return;
        calls += 1;
        stack.push({ n, childValues: [] });
      } else if (event.kind === "return") {
        const frame = stack.pop();
        if (!frame) return;
        const value = event.raised ? null : num(event.value);
        if (value === null) return;
        if (frame.n >= 0) { ensure(frame.n + 1); steps[frame.n] = value; }
        const parent = stack[stack.length - 1];
        if (parent) parent.childValues.push(value);
        if (index === end && frame.childValues.length === 2) {
          jump = { to: frame.n, oneFrom: frame.n - 1, oneValue: frame.childValues[0], twoFrom: frame.n - 2, twoValue: frame.childValues[1], sum: value };
        }
      }
    });
    knight = stack.length ? stack[stack.length - 1].n : top;
    ghosts = stack.slice(0, -1).map((frame) => frame.n);
    if (calls === 0) {
      // Older runners record no call/return events: follow the n of each line instead.
      knight = num(current?.vars?.n) ?? top;
    }
  } else if (mode === "pouch") {
    const a = num(args.a) ?? 0;
    const b = num(args.b) ?? 0;
    const k = pouchStep(a, b);
    const base = k ?? 2;
    top = base;
    ensure(base + 1);
    if (k !== null) { steps[k - 2] = a; steps[k - 1] = b; }
    knight = base - 1;
    pouch = { a, b, names: ["a", "b"] };
    const returned = seen.find((event) => event.kind === "return" && Array.isArray(event.value)) ?? (current?.kind === "outcome" ? current : undefined);
    const value = (returned?.kind === "return" ? returned.value : returned?.actual) as unknown;
    if (Array.isArray(value) && value.length === 2 && num(value[0]) !== null && num(value[1]) !== null) {
      const [x, y] = value as [number, number];
      steps[base] = y;
      knight = base;
      pouch = { a: x, b: y, names: ["a", "b"] };
      if (returned === events[end] || (current?.kind === "outcome" && !seen.some((event) => event.kind === "return"))) {
        jump = { to: base, oneFrom: base - 1, oneValue: b, twoFrom: base - 2, twoValue: a, sum: y };
      }
    }
  } else {
    ensure(top + 1);
    knight = Math.min(top, num(current?.vars?.i) ?? 0);
  }

  // Wrong steps: the first written count that isn't the true number of routes.
  let firstWrong: number | null = null;
  steps.forEach((value, k) => { if (firstWrong === null && value !== null && value !== ways(k)) firstWrong = k; });

  // How the run ended, shown only once the cursor reaches the end.
  let outcome: StairsOutcome | null = null;
  const atEnd = end === events.length - 1;
  if (current?.kind === "outcome" || (atEnd && replay.status !== "passed")) {
    const status = current?.status ?? replay.status;
    if (status === "passed") outcome = { kind: "passed", actual: current?.actual ?? replay.actual };
    else if (status === "wrong_answer") outcome = { kind: "wrong", actual: current?.actual ?? replay.actual, expected: current?.expected ?? replay.expected };
    else if (status === "loop_guard" || status === "over_budget") outcome = { kind: "stuck", message: replay.error?.message ?? "The code never finished." };
    else outcome = { kind: "crash", message: current?.message ?? replay.error?.message ?? "The code stopped with an error.", line: replay.error?.line };
  }

  // The loop counter of the last executed line says which step the code was on when it stopped.
  const lastLine = [...seen].reverse().find((event) => event.kind === "line");
  const loopStep = num(lastLine?.vars?.i);
  const failedStep = outcome?.kind === "crash" || outcome?.kind === "stuck" ? Math.min(top, Math.max(0, loopStep ?? knight + 1)) : null;
  const fallen = jump as StairJump | null;
  if (outcome?.kind === "crash") caption = `The knight fell on step ${failedStep}: ${outcome.message}`;
  else if (outcome?.kind === "stuck") caption = `The knight is stuck on step ${failedStep}: the loop never moved on.`;
  else if (outcome?.kind === "wrong") caption = `Reached the summit with ${formatCount(num(outcome.actual))} routes, but the answer is ${formatCount(num(outcome.expected))}.`;
  else if (outcome?.kind === "passed") caption = `Summit! ${formatCount(num(outcome.actual) ?? steps[top] ?? null)} routes to step ${top}.`;
  else if (fallen) caption = `Step ${fallen.to}: a 1-hop from step ${fallen.oneFrom} (${formatCount(fallen.oneValue)}) + a 2-jump from step ${fallen.twoFrom} (${formatCount(fallen.twoValue)}) = ${formatCount(fallen.sum)} routes.`;
  else if (mode === "recursion" && calls > 0) caption = `Asking step ${knight}: how many routes reach me? (${calls} ${calls === 1 ? "call" : "calls"} so far)`;
  else if (mode === "pouch") caption = `The pouch holds the route counts for steps ${Math.max(knight - 1, 0)} and ${knight}.`;
  else caption = `The knight is on step ${knight}.`;

  return { mode, top, steps, firstWrong, knight, ghosts, pouch, jump, calls, failedStep, outcome, caption, view: top > STAIRS_MAX_VISIBLE ? "scroll" : "stairs" };
}

/** Milliseconds per timeline event so a replay lasts about 20 seconds at 1×. */
export function stairsPace(eventCount: number): number {
  return Math.min(900, Math.max(25, Math.round(20_000 / Math.max(eventCount, 1))));
}
