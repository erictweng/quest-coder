/**
 * Playback plan for the castle staircase (Eric's design):
 *
 * - Loop solutions: each loop step (a new stair computed by `a, b = b, a + b`) plays as four beats,
 *   Add → Slide → Forget → Store. Python evaluates the whole right side first, so Add comes before
 *   anything moves. The first two loop steps play slowly; later ones speed up. ~40 s at 1×.
 * - Recursive solutions: a call tree where every knight is named after its call, ropes show each
 *   split, and answers climb back up to the caller.
 *
 * Everything is derived from the recorded run, so the animation still fails where the code fails.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";
import { pythonText } from "./python-value.ts";
import { STAIRS_MAX_VISIBLE, detectMode, detectPairNames, formatCount, loopJumpEvents } from "./stairs-replay.ts";

export const BEATS = ["add", "slide", "forget", "store"] as const;
export type Beat = (typeof BEATS)[number];
export const BEAT_LABEL: Record<Beat, string> = { add: "Add", slide: "Slide", forget: "Forget", store: "Store" };

export type StairsFrame = {
  /** Timeline event this frame shows. */
  event: number;
  beat: Beat | null;
  /** Which loop step (0-based) this beat belongs to. */
  jumpIndex: number | null;
  /** Duration at 1×. */
  ms: number;
  /** Editor line to highlight (beats point at the assignment line that made the change). */
  line?: number;
};

export const STAIRS_TARGET_MS = 40_000;
export const SLOW_BEAT_MS = 1_400;
export const SLOW_LOOP_STEPS = 2;
const LINE_WEIGHT = 0.35;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function buildStairsFrames(replay: ReplayCase, events: TimelineEvent[]): StairsFrame[] {
  const args = (replay.arguments ?? {}) as Record<string, unknown>;
  const mode = detectMode(events, args);
  const top = typeof args.n === "number" ? args.n : 0;
  const names = mode === "loop" && top <= STAIRS_MAX_VISIBLE ? detectPairNames(events, args) : null;
  const jumps = names ? loopJumpEvents(events, names) : [];
  if (!jumps.length) {
    const ms = clamp(Math.round(STAIRS_TARGET_MS / Math.max(events.length, 1)), 25, 1_800);
    return events.map((_, event) => ({ event, beat: null, jumpIndex: null, ms }));
  }

  // Only loop steps that land on a drawn stair get beats; a loop that runs past the summit (stuck,
  // or counting too far) plays its extra steps as quick single frames.
  const beatJumps = jumps.slice(0, Math.max(top - 1, 1));
  const slowSteps = Math.min(SLOW_LOOP_STEPS, beatJumps.length);
  const fastBeats = (beatJumps.length - slowSteps) * BEATS.length;
  const lineFrames = events.length - beatJumps.length;
  const remaining = Math.max(STAIRS_TARGET_MS - slowSteps * BEATS.length * SLOW_BEAT_MS, 0);
  const unit = remaining / Math.max(fastBeats + LINE_WEIGHT * lineFrames, 1);
  const fastBeat = Math.round(clamp(unit, 250, SLOW_BEAT_MS));
  const lineMs = Math.round(clamp(unit * LINE_WEIGHT, 25, 600));

  const frames: StairsFrame[] = [];
  events.forEach((_, event) => {
    const jumpIndex = beatJumps.indexOf(event);
    if (jumpIndex < 0) {
      frames.push({ event, beat: null, jumpIndex: null, ms: lineMs });
      return;
    }
    // The change shows up on the event after the assignment ran, so beats point back at that line.
    const line = [...events.slice(0, event)].reverse().find((item) => item.kind === "line")?.line;
    const ms = jumpIndex < slowSteps ? SLOW_BEAT_MS : fastBeat;
    for (const beat of BEATS) frames.push({ event, beat, jumpIndex, ms, line });
  });
  return frames;
}

export const framesDuration = (frames: StairsFrame[]) => frames.reduce((total, frame) => total + frame.ms, 0);

/** Splits `x, y = p, q` so each beat can light up the part of the line it acts out. */
export function splitPairAssignment(line: string): { indent: string; left: [string, string]; right: [string, string] } | null {
  const match = /^(\s*)([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s*=\s*(.+?)\s*,\s*(.+?)\s*$/.exec(line);
  if (!match) return null;
  return { indent: match[1], left: [match[2], match[3]], right: [match[4], match[5]] };
}

// ---------------------------------------------------------------- recursion call tree

export type CallStatus = "running" | "waiting" | "done" | "crashed";
export type CallNode = {
  id: number;
  label: string;
  depth: number;
  /** Horizontal slot (leaves are 0, 1, 2, ...; parents sit over their children). */
  x: number;
  parent: number | null;
  /** 0 = first call made by the parent (n-1), 1 = second (n-2). */
  side: number | null;
  status: CallStatus;
  value: number | null;
  childValues: number[];
  /** Earlier calls with exactly the same arguments: the repeated work memoization would save. */
  seenBefore: number;
};
export type CallTree = {
  nodes: CallNode[];
  width: number;
  depth: number;
  /** A child handing its answer back to its caller at this cursor. */
  returning: { from: number; to: number; value: number } | null;
  caption: string | null;
  total: number;
};

type RawCall = { id: number; label: string; parent: number | null; children: number[]; call: number; ret?: number; value: number | null; raised: boolean; depth: number; x: number; side: number | null };

const callLabel = (event: TimelineEvent) => {
  const values = Object.entries(event.vars ?? {}).filter(([name]) => name !== "self").map(([, value]) => value);
  // A call is about its numbers (`go(3)`): shared tables a call can see (a memo dict, a closure list) are left out of
  // the name whenever a number is there, so `go(3)` reads the same however full the memo is.
  const shown = values.some((value) => typeof value === "number") ? values.filter((value) => value === null || typeof value !== "object") : values;
  const args = shown.map((value) => (typeof value === "number" ? formatCount(value) : pythonText(value)));
  return `${event.fn ?? "call"}(${args.join(", ")})`;
};

export function buildCallTree(events: TimelineEvent[], cursor: number): CallTree | null {
  const calls: RawCall[] = [];
  const stack: number[] = [];
  events.forEach((event, index) => {
    if (event.kind === "call") {
      const parent = stack.length ? stack[stack.length - 1] : null;
      const node: RawCall = { id: calls.length, label: callLabel(event), parent, children: [], call: index, value: null, raised: false, depth: stack.length, x: 0, side: null };
      if (parent !== null) { node.side = calls[parent].children.length; calls[parent].children.push(node.id); }
      calls.push(node);
      stack.push(node.id);
    } else if (event.kind === "return") {
      const id = stack.pop();
      if (id === undefined) return;
      calls[id].ret = index;
      calls[id].raised = Boolean(event.raised);
      calls[id].value = typeof event.value === "number" ? event.value : null;
    }
  });
  if (calls.length < 2) return null;

  // Layout on the whole run, so knights never jump around as new calls appear.
  let leaf = 0;
  const place = (id: number) => {
    const node = calls[id];
    if (!node.children.length) { node.x = leaf; leaf += 1; return; }
    node.children.forEach(place);
    node.x = (calls[node.children[0]].x + calls[node.children[node.children.length - 1]].x) / 2;
  };
  calls.filter((node) => node.parent === null).forEach((node) => place(node.id));

  const at = Math.min(Math.max(cursor, 0), events.length - 1);
  const visible = calls.filter((node) => node.call <= at);
  const open = visible.filter((node) => node.ret === undefined || node.ret > at);
  const running = open.length ? open.reduce((deepest, node) => (node.depth >= deepest.depth ? node : deepest)) : null;
  const seenCount = new Map<string, number>();

  const nodes: CallNode[] = visible.map((node) => {
    const seenBefore = seenCount.get(node.label) ?? 0;
    seenCount.set(node.label, seenBefore + 1);
    const done = node.ret !== undefined && node.ret <= at;
    const status: CallStatus = done ? (node.raised ? "crashed" : "done") : node === running ? "running" : "waiting";
    const childValues = node.children.map((child) => calls[child]).filter((child) => child.ret !== undefined && child.ret <= at && child.value !== null).map((child) => child.value as number);
    return { id: node.id, label: node.label, depth: node.depth, x: node.x, parent: node.parent, side: node.side, status, value: done ? node.value : null, childValues, seenBefore };
  });

  const event = events[at];
  let returning: CallTree["returning"] = null;
  let caption: string | null = null;
  const byCall = calls.find((node) => node.call === at);
  const byReturn = calls.find((node) => node.ret === at);
  if (byCall) {
    const parent = byCall.parent !== null ? calls[byCall.parent] : null;
    if (!parent) caption = `${byCall.label} starts the climb.`;
    else if (byCall.side === 0 && parent.children.length > 1) caption = `${parent.label} splits: it asks ${byCall.label} first, then ${calls[parent.children[1]].label}.`;
    else caption = `${parent.label} now asks ${byCall.label}.`;
  } else if (byReturn && event?.kind === "return") {
    const parent = byReturn.parent !== null ? calls[byReturn.parent] : null;
    const values = byReturn.children.map((child) => calls[child].value).filter((value): value is number => value !== null);
    const where = parent ? ` → back up to ${parent.label}` : " → the final answer";
    if (byReturn.raised) caption = `${byReturn.label} crashed.`;
    else if (!byReturn.children.length) caption = `${byReturn.label} is a base case: returns ${formatCount(byReturn.value)}${where}.`;
    else caption = `${byReturn.label} returns ${values.map(formatCount).join(" + ")} = ${formatCount(byReturn.value)}${where}.`;
    if (parent && byReturn.value !== null && !byReturn.raised) returning = { from: byReturn.id, to: parent.id, value: byReturn.value };
  }

  return { nodes, width: Math.max(leaf, 1), depth: Math.max(...calls.map((node) => node.depth)) + 1, returning, caption, total: calls.length };
}
