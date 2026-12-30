/**
 * The Royal Scroll (Tutorial Island · the Royal Joust): the replay scene's state, read from the real timeline.
 *
 * The scroll is a stack drawn newest-on-top; in Python it's a list whose END is the top (scroll[-1]). The runner records
 * the player's own list (tracked names below) on every event and a `read` event for each call it takes from
 * `operations` (or `shouts`), so each frame shows exactly what the player's code did after one call: a wrong combo shows
 * the wrong number. Pure module (unit-tested); the component is components/replay/joust-scroll.tsx.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";
import { pythonText } from "./python-value.ts";

/** Names the player's scroll may go by (the runner tracks these). The first one found wins. */
export const SCROLL_NAMES = ["scroll", "stack", "scores", "score_list", "record", "records", "points", "st", "res", "result", "ans"] as const;
export type CallKind = "write" | "tear" | "double" | "combo";
export type ScrollKind = "start" | CallKind | "end";

export type ScrollFrame = {
  /** Timeline event this frame shows (editor line + vars). */
  event: number;
  /** Editor line that made this step's change. */
  line?: number;
  /** 0-based call, or null for the start/end frames. */
  callIndex: number | null;
  call: string | null;
  kind: ScrollKind;
  /** The scroll after this step, oldest first (null: the code's list couldn't be found). */
  lines: number[] | null;
  /** Indexes (oldest-first, in `lines`) of the lines this call reads: the top one for D, the top two for +. */
  read: number[];
  /** A new line inked on top this step. */
  added: boolean;
  /** The value torn off by C. */
  torn: number | null;
  /** End frame: what the code returned. */
  total: unknown;
  /** Story caption; the scene's aria-label says the same. */
  caption: string;
  /** What the call should have produced, when the code did something else (shown in the caption). */
  mismatch: boolean;
  /** Duration at 1×. */
  ms: number;
};

export const KNIGHTS = ["Sir Lancelittle", "Dame Pokesalot", "Sir Moo-ington", "Sir Oopsalot", "Dame Wobbleshield", "Sir Reginald the Moist", "Sir Tippytoes"];
export const OBJECTIONS = ["He was riding a cow!", "His lance was a baguette.", "That was my nephew. He's grounded.", "I blinked.", "The horse was clearly embarrassed.", "Too much feather on that helmet."];

export function callKind(call: string): CallKind {
  return call === "C" ? "tear" : call === "D" ? "double" : call === "+" ? "combo" : "write";
}

const isNumberList = (value: unknown): value is number[] => Array.isArray(value) && value.every((item) => typeof item === "number");

/** The player's scroll in one event's vars, if any. */
export function scrollIn(vars: Record<string, unknown> | undefined): number[] | null {
  if (!vars) return null;
  for (const name of SCROLL_NAMES) if (isNumberList(vars[name])) return vars[name] as number[];
  return null;
}

/** The latest scroll recorded at or before event `at`. */
function scrollAt(events: TimelineEvent[], at: number): number[] | null {
  for (let i = Math.min(at, events.length - 1); i >= 0; i -= 1) {
    const found = scrollIn(events[i].vars);
    if (found) return found;
  }
  return null;
}

function knight(index: number) { return KNIGHTS[index % KNIGHTS.length]; }
function sameList(a: number[] | null, b: number[] | null) { return Boolean(a && b && a.length === b.length && a.every((v, i) => v === b[i])); }

/** What one call does to a scroll (the rules, for captions and for spotting code that did something else). */
export function applyCall(before: number[], call: string): number[] | null {
  const kind = callKind(call);
  if (kind === "tear") return before.length ? before.slice(0, -1) : null;
  if (kind === "double") return before.length ? [...before, before[before.length - 1] * 2] : null;
  if (kind === "combo") return before.length >= 2 ? [...before, before[before.length - 1] + before[before.length - 2]] : null;
  const value = Number.parseInt(call, 10);
  return Number.isNaN(value) ? null : [...before, value];
}

function callCaption(call: string, index: number, before: number[], after: number[] | null, objectionNo: number): { caption: string; mismatch: boolean } {
  const kind = callKind(call);
  const want = applyCall(before, call);
  const top = before[before.length - 1];
  let caption: string;
  if (kind === "tear") caption = `KING: "That doesn't count! ${OBJECTIONS[objectionNo % OBJECTIONS.length]}" Pip tears off ${top}.`;
  else if (kind === "double") caption = `The crowd goes wild! Top line ${top} × 2 = ${top * 2}.`;
  else if (kind === "combo") caption = `COMBO! Top two lines: ${top} + ${before[before.length - 2]} = ${top + before[before.length - 2]}.`;
  else {
    const value = Number.parseInt(call, 10);
    caption = value < 0 ? `${knight(index)} hit his own horse: ${value}.` : `${knight(index)} scores ${value}.`;
  }
  const mismatch = Boolean(after && want && !sameList(after, want));
  if (mismatch && after) {
    caption += kind === "tear" ? ` But your scroll now reads ${describe(after)}.` : ` But your code wrote ${after.length ? after[after.length - 1] : "nothing"} on top.`;
  }
  return { caption, mismatch };
}

/** "5, -4, 9" newest first, or "blank". */
export function describe(lines: number[]): string {
  return lines.length ? `${[...lines].reverse().join(", ")} (top first)` : "blank";
}

/** The last line the body ran for one call: from the call's read up to the loop header coming round again. */
function actionLine(events: TimelineEvent[], from: number, to: number, header?: number): number | undefined {
  let found: number | undefined;
  for (let i = from + 1; i <= Math.min(to, events.length - 1); i += 1) {
    const e = events[i];
    if (e.kind !== "line" || !e.line) continue;
    if (e.line === header) break;
    found = e.line;
  }
  return found ?? events[to]?.line;
}

const MS = { start: 1100, call: 1500, end: 1800 } as const;

/**
 * Frames for one replay: the blank (or given) scroll, one frame per call the code took, then sunset with the total.
 * Returns null when the case isn't a scroll case (e.g. Quest 1's single shout).
 */
export function buildScrollFrames(replay: ReplayCase): ScrollFrame[] | null {
  const args = (replay.arguments ?? {}) as Record<string, unknown>;
  const events = replay.events ?? [];
  const outcome = events.findIndex((e) => e.kind === "outcome");
  const last = outcome >= 0 ? outcome : Math.max(0, events.length - 1);
  const callsName = Array.isArray(args.operations) ? "operations" : Array.isArray(args.shouts) ? "shouts" : null;
  const ending = (lines: number[] | null): ScrollFrame => {
    const total = replay.actual;
    const passed = replay.passed;
    const error = replay.error?.message;
    let caption: string;
    if (error) caption = `The scroll tore: ${error}`;
    else if (callsName === "operations") caption = passed ? `Sunset. Pip reads the King the total: ${lines && lines.length ? lines.join(" + ") : "nothing"} = ${String(total)}.` : `Sunset. You read the King ${String(total)}, but the scroll adds up to ${String(replay.expected)}. The King counts on his fingers…`;
    else caption = passed ? `Pip hands the King the scroll: ${lines ? describe(lines) : String(total)}.` : `The King expected ${pythonText(replay.expected)}, but got ${pythonText(total)}.`;
    return { event: last, line: undefined, callIndex: null, call: null, kind: "end", lines, read: lines && callsName === "operations" ? lines.map((_, i) => i) : [], added: false, torn: null, total, caption, mismatch: !passed, ms: MS.end };
  };

  if (callsName) {
    const calls = (args[callsName] as unknown[]).map(String);
    const reads: number[] = [];
    let from = 0;
    for (let k = 0; k < calls.length; k += 1) {
      const at = events.findIndex((e, i) => i >= from && e.kind === "read" && e.ref?.name === callsName && e.ref.index === k && !e.offEnd);
      if (at < 0) break;
      reads.push(at);
      from = at + 1;
    }
    const header = reads.length ? events[reads[0]].line : undefined;
    const startLines = reads.length ? scrollAt(events, reads[0]) ?? [] : scrollAt(events, last) ?? [];
    const frames: ScrollFrame[] = [{
      event: reads.length ? reads[0] : 0, line: reads.length ? events[reads[0]].line : undefined, callIndex: null, call: null, kind: "start",
      lines: startLines, read: [], added: false, torn: null, total: null, caption: callsName === "shouts" ? "Pip unrolls a blank scroll. The shouts are coming." : "Pip unrolls a blank scroll. The tournament begins.", mismatch: false, ms: MS.start
    }];
    let before: number[] = startLines;
    let objections = 0;
    reads.forEach((readAt, k) => {
      const end = k + 1 < reads.length ? reads[k + 1] : last;
      const call = calls[k];
      const kind = callsName === "shouts" ? "write" : callKind(call);
      const after = scrollAt(events, end);
      const { caption, mismatch } = callCaption(callsName === "shouts" ? String(Number.parseInt(call, 10)) : call, k, before, after, objections);
      if (kind === "tear") objections += 1;
      const known = after ?? null;
      frames.push({
        event: end, line: actionLine(events, readAt, end, header), callIndex: k, call, kind, lines: known,
        read: kind === "double" ? [before.length - 1] : kind === "combo" ? [before.length - 2, before.length - 1] : [],
        added: Boolean(known && known.length > before.length), torn: kind === "tear" && before.length ? before[before.length - 1] : null,
        total: null, caption, mismatch, ms: MS.call
      });
      if (known) before = known;
    });
    frames.push(ending(scrollAt(events, last) ?? before));
    return frames;
  }

  if (isNumberList(args.scroll)) {
    const given = args.scroll;
    const after = isNumberList(replay.actual) ? replay.actual : scrollAt(events, last);
    let kind: CallKind = "write";
    let call = "";
    if (after && after.length < given.length) { kind = "tear"; call = "C"; }
    else if (after && after.length === given.length + 1 && given.length >= 1 && after[after.length - 1] === given[given.length - 1] * 2) { kind = "double"; call = "D"; }
    else if (after && after.length === given.length + 1 && given.length >= 2 && after[after.length - 1] === given[given.length - 1] + given[given.length - 2]) { kind = "combo"; call = "+"; }
    else if (after && after.length > given.length) { call = String(after[after.length - 1]); }
    const caption = !after ? "Pip waits for your code to change the scroll." : call ? callCaption(call, 0, given, after, 0).caption : "The scroll didn't change.";
    const lineEvent = [...events.keys()].reverse().find((i) => events[i].kind === "line" && i < last);
    return [
      { event: 0, line: events[0]?.line, callIndex: null, call: null, kind: "start", lines: given, read: [], added: false, torn: null, total: null, caption: `Pip holds up the scroll: ${describe(given)}.`, mismatch: false, ms: MS.start },
      { event: lineEvent ?? last, line: lineEvent !== undefined ? events[lineEvent].line : undefined, callIndex: 0, call: call || null, kind, lines: after, read: kind === "double" ? [given.length - 1] : kind === "combo" ? [given.length - 2, given.length - 1] : [], added: Boolean(after && after.length > given.length), torn: kind === "tear" ? given[given.length - 1] : null, total: null, caption, mismatch: false, ms: MS.call },
      ending(after)
    ];
  }
  return null;
}

/** Before the first Run: the example case's calls (or scroll), nothing played yet. */
export function scrollPreview(input: Record<string, unknown> | undefined): { calls: string[] | null; lines: number[] } | null {
  if (!input) return null;
  if (Array.isArray(input.operations)) return { calls: input.operations.map(String), lines: [] };
  if (Array.isArray(input.shouts)) return { calls: input.shouts.map(String), lines: [] };
  if (isNumberList(input.scroll)) return { calls: null, lines: input.scroll };
  return null;
}

/** The scene in words (aria-label and screen-reader caption say the same as the picture). */
export function describeFrame(frame: ScrollFrame, calls: string[] | null): string {
  const step = frame.callIndex !== null && calls ? `Call ${frame.callIndex + 1} of ${calls.length}: ${frame.call}. ` : "";
  const scroll = frame.lines ? `Royal Scroll, top line first: ${frame.lines.length ? [...frame.lines].reverse().join(", ") : "blank"}.` : "Royal Scroll: your code's list wasn't found.";
  return `${step}${frame.caption} ${scroll}`;
}
