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
import { repeatedWorkMessage } from "./repeated-work.ts";

export const STAIRS_MAX_VISIBLE = 12;

export type StairJump = { to: number; oneFrom: number; oneValue: number; twoFrom: number; twoValue: number; sum: number };
export type StairsOutcome =
  | { kind: "passed"; actual: unknown }
  | { kind: "wrong"; actual: unknown; expected: unknown }
  | { kind: "crash"; message: string; line?: number }
  | { kind: "stuck"; message: string }
  /** The call budget ran out (e.g. recursion without a memo): the code may be right, just far too much repeated work. */
  | { kind: "repeated"; message: string };
export type VarChange = { name: string; from: unknown; to: unknown; same: boolean };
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
  /** Loop step at this cursor: every variable that changed since the previous loop step. */
  changes: VarChange[] | null;
  /** Step the code was working on when it crashed or got stuck. */
  failedStep: number | null;
  outcome: StairsOutcome | null;
  caption: string;
  /** Plain note when the scene couldn't follow the code (a loop without a value pair), else null. */
  note: string | null;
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

const LOOP_COUNTERS = new Set(["i", "j", "k", "step", "_"]);
const PAIR_FALLBACKS: Array<[string, string]> = [["a", "b"], ["prev", "curr"]];

/**
 * The loop's header line: the line the code jumps BACK to most often in one call (a `for`/`while` line runs once
 * per pass). Indexes of its visits split the run into passes; null when the code never looped.
 */
export function loopHeaderVisits(events: TimelineEvent[]): number[] | null {
  return loopPasses(events).visits;
}

type LoopPasses = { visits: number[] | null; passBefore: Int32Array | null };
// Scenes rebuild their model on every replay step; the run never changes, so its loop shape is worked out once.
const passCache = new WeakMap<TimelineEvent[], LoopPasses>();

function loopPasses(events: TimelineEvent[]): LoopPasses {
  const cached = passCache.get(events);
  if (cached) return cached;
  let depth = 0;
  const lastLine = new Map<number, number>();
  const backs = new Map<string, number>();
  const at: Array<{ index: number; key: string }> = [];
  events.forEach((event, index) => {
    if (event.kind === "call") { depth += 1; lastLine.delete(depth); return; }
    if (event.kind === "return") { lastLine.delete(depth); depth = Math.max(0, depth - 1); return; }
    if (event.kind !== "line" || typeof event.line !== "number") return;
    const key = `${depth}:${event.line}`;
    const before = lastLine.get(depth);
    if (before !== undefined && event.line <= before) backs.set(key, (backs.get(key) ?? 0) + 1);
    lastLine.set(depth, event.line);
    at.push({ index, key });
  });
  let header: string | null = null;
  let most = 0;
  for (const [key, count] of backs) if (count > most) { header = key; most = count; }
  let result: LoopPasses = { visits: null, passBefore: null };
  if (header) {
    const visits = at.filter((item) => item.key === header).map((item) => item.index);
    // passBefore[i] = how many header visits come before event i: the pass a change at event i belongs to.
    const passBefore = new Int32Array(events.length + 1);
    let v = 0;
    for (let i = 0; i <= events.length; i += 1) {
      passBefore[i] = v;
      if (visits[v] === i) v += 1;
    }
    result = { visits, passBefore };
  }
  passCache.set(events, result);
  return result;
}

type Pair = { a: number; b: number; names: [string, string] };

/**
 * Timeline indexes where the pair (x, y) changed, one per loop pass: a pass that changes the pair in several
 * statements (`current = p1 + p2; p2 = p1; p1 = current`) counts once, at its last change. Without a loop header
 * every change counts.
 */
function pairChanges(events: TimelineEvent[], names: [string, string], passBefore: Int32Array | null): number[] {
  const raw: number[] = [];
  let last: Pair | null = null;
  events.forEach((event, index) => {
    const pair = pairOf(event.vars, names);
    if (!pair) return;
    if (last && (pair.a !== last.a || pair.b !== last.b)) raw.push(index);
    last = pair;
  });
  if (!passBefore) return raw;
  // A change at index c belongs to the pass that ends at the first header visit at or after c.
  return raw.filter((c, k) => k === raw.length - 1 || passBefore[raw[k + 1]] !== passBefore[c]);
}

const pairCache = new WeakMap<TimelineEvent[], Map<string, [string, string] | null>>();

/**
 * Which two variables are the "pouch": two whole numbers that shift every pass, the newer value moving into the
 * older slot (x gets y's old value) while y gets a new one, like (x, y) -> (y, x + y). Found from the recorded run by
 * behaviour, so any names work (prev2/prev1, one/two, x/y, ...), in one line or with a temp variable. Null when no
 * pair behaves like that (and the old a/b, prev/curr names aren't there either).
 */
export function detectPairNames(events: TimelineEvent[], args: Record<string, unknown> = {}): [string, string] | null {
  const argKey = Object.keys(args).sort().join(",");
  const cached = pairCache.get(events)?.get(argKey);
  if (cached !== undefined) return cached;
  const found = findPairNames(events, args);
  if (!pairCache.has(events)) pairCache.set(events, new Map());
  pairCache.get(events)!.set(argKey, found);
  return found;
}

function findPairNames(events: TimelineEvent[], args: Record<string, unknown>): [string, string] | null {
  const candidates = new Set<string>();
  for (const event of events) for (const [name, value] of Object.entries(event.vars ?? {})) {
    if (num(value) !== null && !(name in args) && !LOOP_COUNTERS.has(name)) candidates.add(name);
  }
  const names = [...candidates];
  const { passBefore } = loopPasses(events);
  let best: [string, string] | null = null;
  let bestScore = 0;
  for (const x of names) for (const y of names) {
    if (x === y) continue;
    const pair: [string, string] = [x, y];
    const start = events.find((event) => pairOf(event.vars, pair));
    if (!start) continue;
    let before = pairOf(start.vars, pair)!;
    let score = 0;
    for (const index of pairChanges(events, pair, passBefore)) {
      const now = pairOf(events[index].vars, pair)!;
      // The shift (x takes y's old value, y gets a new one) is what makes a pair; a new y that is the sum of the
      // old two (routes add up) breaks ties against counters that happen to step in lockstep (`p = q; q += 1`).
      if (now.a === before.b && now.b !== before.b) score += now.b === before.a + before.b ? 2 : 1;
      before = now;
    }
    if (score > bestScore) { best = pair; bestScore = score; }
  }
  if (best) return best;
  for (const pair of PAIR_FALLBACKS) if (candidates.has(pair[0]) && candidates.has(pair[1])) return pair;
  return null;
}

function pairOf(vars: Record<string, unknown> | undefined, names?: [string, string]): Pair | null {
  if (!vars) return null;
  for (const [x, y] of names ? [names] : PAIR_FALLBACKS) {
    const a = num(vars[x]);
    const b = num(vars[y]);
    if (a !== null && b !== null) return { a, b, names: [x, y] };
  }
  return null;
}

/** Timeline indexes where the pouch pair finished a loop pass: each is one loop step (a new stair computed). */
export function loopJumpEvents(events: TimelineEvent[], names: [string, string]): number[] {
  return pairChanges(events, names, loopPasses(events).passBefore);
}

/** The number a call is about: `n`, else its first whole-number argument (`go(k)`, `climb(step)`...). */
export function callArg(event: TimelineEvent): number | null {
  const vars = event.vars ?? {};
  const n = num(vars.n);
  if (n !== null) return n;
  for (const [name, value] of Object.entries(vars)) if (name !== "self" && num(value) !== null) return num(value);
  return null;
}

/** True when some function is called again while a call of it is still open: recursion, whatever its names. */
function recurses(events: TimelineEvent[]): boolean {
  const open: string[] = [];
  for (const event of events) {
    if (event.kind === "call") {
      const fn = event.fn ?? "";
      if (open.includes(fn) && callArg(event) !== null) return true;
      open.push(fn);
    } else if (event.kind === "return") open.pop();
  }
  return false;
}

const listOf = (vars: Record<string, unknown> | undefined): number[] | null => {
  for (const name of ["ways", "dp"]) {
    const value = vars?.[name];
    if (Array.isArray(value) && value.every((item) => typeof item === "number")) return value as number[];
  }
  return null;
};

export function detectMode(events: TimelineEvent[], args: Record<string, unknown>): StairsMode {
  if (num(args.n) === null && num(args.a) !== null && num(args.b) !== null) return "pouch";
  const ns = new Set(events.filter((event) => event.kind === "call").map((event) => num(event.vars?.n)).filter((n) => n !== null));
  if (ns.size > 1 || recurses(events)) return "recursion";
  if (events.some((event) => listOf(event.vars))) return "scroll";
  const names = detectPairNames(events, args);
  if (names && events.some((event) => pairOf(event.vars, names))) return "loop";
  return "unknown";
}

/** Shown under the stairs when the run looped but no two numbers handed their values along. */
export const NO_PAIR_NOTE = "No two numbers were seen handing their values along each pass (like a, b = b, a + b), so the knight just walks the stairs.";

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

  let changes: VarChange[] | null = null;
  let note: string | null = null;
  if (mode === "loop") {
    ensure(top + 1);
    const names = detectPairNames(events, args)!;
    const jumps = new Set(loopJumpEvents(events, names));
    let last: Pair | null = null;
    let lastVars: Record<string, unknown> = {};
    let known = -1;
    seen.forEach((event, index) => {
      const pair = pairOf(event.vars, names);
      if (!pair) return;
      if (!last) {
        lastVars = event.vars ?? {};
        // Usual start a, b = 1, 1 is steps 0 and 1; a start of 0, 1 means "before step 0" and step 0.
        known = pair.a === 0 && pair.b === 1 ? 0 : 1;
        if (known === 1) steps[0] = pair.a;
        steps[known] = pair.b;
        last = pair;
      } else if (jumps.has(index)) {
        // One stair per loop pass, even when the pass moved the pair in several statements (via a temp variable).
        known += 1;
        ensure(known + 1);
        steps[known] = pair.b;
        if (index === end) {
          jump = { to: known, oneFrom: known - 1, oneValue: last.b, twoFrom: known - 2, twoValue: last.a, sum: pair.b };
          changes = diffVars(lastVars, event.vars ?? {}, names);
        }
        lastVars = event.vars ?? {};
        last = pair;
      }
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
        const n = callArg(event);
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
    // A run that looped (a header line came round again) but had no pair: say so plainly instead of guessing.
    if (loopHeaderVisits(events)) note = NO_PAIR_NOTE;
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
    else if (status === "repeated_work") outcome = { kind: "repeated", message: repeatedWorkMessage(replay.error) };
    else outcome = { kind: "crash", message: current?.message ?? replay.error?.message ?? "The code stopped with an error.", line: replay.error?.line };
  }

  // The loop counter of the last executed line says which step the code was on when it stopped.
  const lastLine = [...seen].reverse().find((event) => event.kind === "line");
  const loopStep = num(lastLine?.vars?.i);
  const failedStep = outcome?.kind === "crash" || outcome?.kind === "stuck" ? Math.min(top, Math.max(0, loopStep ?? knight + 1)) : null;
  const fallen = jump as StairJump | null;
  if (outcome?.kind === "crash") caption = `The knight fell on step ${failedStep}: ${outcome.message}`;
  else if (outcome?.kind === "stuck") caption = `The knight is stuck on step ${failedStep}: the loop never moved on.`;
  else if (outcome?.kind === "repeated") caption = outcome.message;
  else if (outcome?.kind === "wrong") caption = `Reached the summit with ${formatCount(num(outcome.actual))} routes, but the answer is ${formatCount(num(outcome.expected))}.`;
  else if (outcome?.kind === "passed") caption = `Summit! ${formatCount(num(outcome.actual) ?? steps[top] ?? null)} routes to step ${top}.`;
  else if (fallen) caption = `Step ${fallen.to}: a 1-hop from step ${fallen.oneFrom} (${formatCount(fallen.oneValue)}) + a 2-jump from step ${fallen.twoFrom} (${formatCount(fallen.twoValue)}) = ${formatCount(fallen.sum)} routes.`;
  else if (mode === "recursion" && calls > 0) caption = `Asking step ${knight}: how many routes reach me? (${calls} ${calls === 1 ? "call" : "calls"} so far)`;
  else if (mode === "pouch") caption = `The pouch holds the route counts for steps ${Math.max(knight - 1, 0)} and ${knight}.`;
  else caption = `The knight is on step ${knight}.`;

  return { mode, top, steps, firstWrong, knight, ghosts, pouch, jump, calls, changes, failedStep, outcome, caption, note, view: top > STAIRS_MAX_VISIBLE ? "scroll" : "stairs" };
}

/** At most this many change chips per loop step: the runner now records every whole-number local, so a long body
 * with many counters must not turn the chip row into clutter. Changed ones come first, so they always make it. */
export const MAX_CHANGE_CHIPS = 6;

/** Changed variables first (pouch pair, then the rest), then unchanged ones, dimmed in the scene. */
function diffVars(before: Record<string, unknown>, after: Record<string, unknown>, names: [string, string]): VarChange[] {
  const order = [...names, ...Object.keys(after).filter((name) => !names.includes(name))];
  const rows = order.filter((name) => name in after).map((name) => ({ name, from: before[name], to: after[name], same: before[name] === after[name] }));
  return [...rows.filter((row) => !row.same), ...rows.filter((row) => row.same)].slice(0, MAX_CHANGE_CHIPS);
}

/** Milliseconds per timeline event so a replay lasts about 20 seconds at 1×. */
export function stairsPace(eventCount: number): number {
  return Math.min(900, Math.max(25, Math.round(20_000 / Math.max(eventCount, 1))));
}
