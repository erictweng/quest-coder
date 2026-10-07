/**
 * The Dance Card (Tutorial Island · Sir Wobblesworth): the replay scene's state, read from the real timeline.
 *
 * The card is the string of steps (U/D/L/R); the village is a grid drawn like a maths graph, so U is y + 1 and goes UP
 * the page, and his doormat is (0, 0). Every frame comes from recorded data: one loop pass of the player's code = one
 * letter of the card, and where he stands is the player's own `x` / `y` (runner TRACKED_NAMES) after that pass, so a
 * wrong walk is drawn as the code walked it. The end frame reads what the code RETURNED against where he really stands
 * ("only x checked", "said True with steps still on the card"). The true answer is only used to say where it went
 * wrong. Pure module (unit-tested); the component is components/replay/wobble-dance.tsx.
 *
 * Three shapes share the scene, picked from the case's arguments:
 * - `walk`: a card to dance (`moves` for the boss, `path` for Q4): the whole walk, ending on the final tile.
 * - `one`: Q3 `take_step(x, y, step)`: one step on the grid from the tile he was given.
 * - `count`: Q1/Q2 (`card`, optional `letter`): the card only, letters the code counted lit.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";

export type DanceMode = "walk" | "one" | "count";
export type DanceKind = "start" | "step" | "skip" | "end";
export type Tile = [number, number];

export type DanceFrame = {
  /** Timeline event this frame shows (vars panel + editor fallback). */
  event: number;
  /** Editor line that caused this frame's change. */
  line?: number;
  /** Duration at 1×. */
  ms: number;
  kind: DanceKind;
  /** Card index this frame is about (the step, or the last step of a skip); -1 before the first step. */
  k: number;
  /** Skip frames: the first card index folded into this frame. */
  from?: number;
  /** Letters of the card the code has read so far. */
  done: number;
  /** walk / one: every tile he has stood on, start first; null when the code's x / y weren't recorded. */
  path: Tile[] | null;
  /** count: the player's counter after this frame (null: not found). */
  counter: number | null;
  /** count: card indexes the code counted so far. */
  counted: number[];
  /** Story caption; the aria-label starts with the same words. */
  caption: string;
  /** The code did something the card doesn't say (or was right only by luck): ember caption. */
  off: boolean;
  /** End frame of a clean pass. */
  good: boolean;
  /** End: the code returned with letters still unread (they're drawn dashed). */
  early: boolean;
  /** End: the turnip patch (a final tile that isn't home). */
  turnips: boolean;
  /** End: what the code returned, as Python writes it. */
  said?: string;
};

export type DanceScene = {
  mode: DanceMode;
  card: string;
  /** count mode, Q2: the letter being counted. */
  letter?: string;
  /** The recording stopped before the card did (huge hidden cards). */
  truncated: boolean;
  frames: DanceFrame[];
};

export const MOVE: Record<string, Tile> = { U: [0, 1], D: [0, -1], L: [-1, 0], R: [1, 0] };
export const ARROW: Record<string, string> = { U: "↑", D: "↓", L: "←", R: "→" };
const WORD: Record<string, string> = { U: "up", D: "down", L: "left", R: "right" };
export const HICCUPS = ["He hiccups.", "He salutes a goose.", "He apologises to a fence post.", "He bows to a cabbage.", "He trips over nothing.", "He sings one line of a ballad.", "He loses a boot, finds it.", "He compliments the moon."];
/** Counter names the runner tracks, first found wins. */
export const COUNTER_NAMES = ["count", "steps", "total", "n"] as const;

/** Cards longer than this fold into "…" around the current step. */
export const CARD_FOLD = 24;
/** More loop passes than this: the middle of the walk plays as a few folded "skip" frames. */
const FRAME_FOLD = 40;
const HEAD = 12;
const TAIL = 6;
const MIDDLE_FRAMES = 12;
/** The grid shows at most this many tiles each side of him (13 × 13). */
export const GRID_REACH = 6;

const fmt = (n: number) => n.toLocaleString("en-US");
export const tileText = (p: Tile) => `(${p[0]}, ${p[1]})`;
const isHome = (p: Tile) => p[0] === 0 && p[1] === 0;
const same = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];
const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;
/** "an L", "an R", "a U", "a D" (said the way it sounds). */
const an = (letter: string) => `${/^[AEFHILMNORSX]$/.test(letter) ? "an" : "a"} ${letter}`;

/** A returned value the way Python prints it: True / False / None / (1, 1). */
export function pyText(value: unknown): string {
  if (value === true) return "True";
  if (value === false) return "False";
  if (value === null || value === undefined) return "None";
  if (Array.isArray(value)) return `(${value.map(pyText).join(", ")})`;
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

const asTile = (value: unknown): Tile | null =>
  Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "number") ? [value[0] as number, value[1] as number] : null;

function posIn(vars: Record<string, unknown> | undefined): Tile | null {
  if (!vars || typeof vars.x !== "number" || typeof vars.y !== "number") return null;
  return [vars.x, vars.y];
}

function counterIn(vars: Record<string, unknown> | undefined): number | null {
  if (!vars) return null;
  for (const name of COUNTER_NAMES) if (typeof vars[name] === "number") return vars[name] as number;
  return null;
}

/** The latest value `read` finds at or before event `at`. */
function latest<T>(events: TimelineEvent[], at: number, read: (vars: Record<string, unknown> | undefined) => T | null): T | null {
  for (let i = Math.min(at, events.length - 1); i >= 0; i -= 1) {
    const found = read(events[i].vars);
    if (found !== null) return found;
  }
  return null;
}

/** Which scene shape a case is, from its arguments; null keeps the generic replay. */
export function danceMode(args: Record<string, unknown> | undefined): DanceMode | null {
  if (!args) return null;
  if (typeof args.moves === "string" || typeof args.path === "string") return "walk";
  if (typeof args.card === "string") return "count";
  if (typeof args.x === "number" && typeof args.y === "number" && typeof args.step === "string") return "one";
  return null;
}

function cardOf(mode: DanceMode, args: Record<string, unknown>): string {
  if (mode === "one") return String(args.step);
  return String(args.moves ?? args.path ?? args.card ?? "");
}

type Pass = { start: number; end: number };

/**
 * One loop pass per card letter. The loop header is the first line the code runs twice; each visit starts a pass,
 * and the last visit counts only if the body ran after it (a `return` from inside the loop). No loop: one pass over
 * the whole call (Q3's single step).
 */
function loopPasses(events: TimelineEvent[], last: number, truncated: boolean): Pass[] | null {
  const lines: number[] = [];
  for (let i = 0; i < last; i += 1) if (events[i].kind === "line" && events[i].line) lines.push(i);
  const seen = new Set<number>();
  let header: number | undefined;
  for (const i of lines) {
    const line = events[i].line!;
    if (seen.has(line)) { header = line; break; }
    seen.add(line);
  }
  if (header === undefined) return null;
  const visits = lines.filter((i) => events[i].line === header);
  const body = new Set<number>();
  for (let v = 0; v + 1 < visits.length; v += 1) {
    for (const i of lines) if (i > visits[v] && i < visits[v + 1]) body.add(events[i].line!);
  }
  const passes: Pass[] = [];
  visits.forEach((at, v) => {
    const end = v + 1 < visits.length ? visits[v + 1] : last;
    if (v + 1 < visits.length) { passes.push({ start: at, end }); return; }
    const next = lines.find((i) => i > at);
    if (next !== undefined && body.has(events[next].line!)) passes.push({ start: at, end });
  });
  // A cut-off recording: the last pass may not have finished.
  if (truncated && passes.length) passes.pop();
  return passes;
}

/** The line that made the change inside one pass: the line event right before the value moved, else the last body line. */
function causeLine(events: TimelineEvent[], pass: Pass, changed: (vars: Record<string, unknown> | undefined) => boolean): number | undefined {
  let lastLine: number | undefined;
  for (let i = pass.start + 1; i <= Math.min(pass.end, events.length - 1); i += 1) {
    const e = events[i];
    if (changed(e.vars)) return lastLine ?? events[pass.start].line;
    if (e.kind === "line" && e.line && i < pass.end) lastLine = e.line;
  }
  return lastLine ?? events[pass.start].line;
}

/** The last event index of a pass that still belongs to it (the next header visit shows the pass's result). */
function passEvent(events: TimelineEvent[], pass: Pass, last: number): number {
  if (pass.end < last) return pass.end;
  for (let i = last - 1; i > pass.start; i -= 1) if (events[i].kind === "line") return i;
  return pass.start;
}

/** Which passes get their own frame: all of them, or the head and tail with the middle folded into a few skips. */
function framePlan(count: number): Array<{ from: number; to: number }> {
  if (count <= FRAME_FOLD) return Array.from({ length: count }, (_, k) => ({ from: k, to: k }));
  const plan: Array<{ from: number; to: number }> = [];
  for (let k = 0; k < HEAD; k += 1) plan.push({ from: k, to: k });
  const midStart = HEAD;
  const midEnd = count - TAIL; // exclusive
  const size = Math.ceil((midEnd - midStart) / MIDDLE_FRAMES);
  for (let from = midStart; from < midEnd; from += size) plan.push({ from, to: Math.min(midEnd, from + size) - 1 });
  for (let k = midEnd; k < count; k += 1) plan.push({ from: k, to: k });
  return plan;
}

function stepCaption(mode: DanceMode, card: string, k: number, before: Tile, after: Tile): { caption: string; off: boolean } {
  const letter = card[k] ?? "?";
  const move = MOVE[letter];
  if (!move) return { caption: `${letter}: that isn't a dance step. Now at ${tileText(after)}.`, off: false };
  const want: Tile = [before[0] + move[0], before[1] + move[1]];
  if (same(after, before)) return { caption: `${letter}: the card says one step ${WORD[letter]}, but your code didn't move him. Still at ${tileText(after)}.`, off: true };
  if (!same(after, want)) return { caption: `${letter}: your code took him to ${tileText(after)}, but one step ${WORD[letter]} from ${tileText(before)} is ${tileText(want)}.`, off: true };
  const left = card.length - 1 - k;
  if (mode === "walk" && isHome(after) && left > 0) return { caption: `${letter}: on his doormat! But the card isn't finished: ${plural(left, "more step")}. Keep dancing.`, off: false };
  return { caption: `${letter}: one step ${WORD[letter]}. ${HICCUPS[k % HICCUPS.length]} Now at ${tileText(after)}.`, off: false };
}

const MS = { start: 1300, step: 1100, quick: 650, skip: 900, end: 1900 } as const;

/** Frames for one replay, or null when the case isn't a Dance Card case (other quests keep the generic replay). */
export function buildDanceScene(replay: ReplayCase): DanceScene | null {
  const args = (replay.arguments ?? {}) as Record<string, unknown>;
  const mode = danceMode(args);
  if (!mode) return null;
  const card = cardOf(mode, args);
  const letter = mode === "count" && typeof args.letter === "string" ? args.letter : undefined;
  const events = replay.events ?? [];
  const outcome = events.findIndex((e) => e.kind === "outcome");
  const last = outcome >= 0 ? outcome : events.length;
  const truncated = Boolean(replay.summary?.truncated) || (outcome < 0 && events.length > 0);
  const returned = events.some((e) => e.kind === "return" && !e.raised);
  const firstLine = events.find((e) => e.kind === "line")?.line;
  const lastLineAt = [...events.keys()].reverse().find((i) => i < last && events[i].kind === "line");
  const endLine = lastLineAt !== undefined ? events[lastLineAt].line : undefined;

  // No loop in a walk / count (e.g. moves.count("U") == moves.count("D")): nothing was walked, so no step frames.
  const passes: Pass[] = mode === "one" ? (last > 0 ? [{ start: 0, end: last }] : []) : loopPasses(events, last, truncated) ?? [];
  const walked = passes.length > 0 || !card.length;
  const quick = passes.length > 12;
  const frames: DanceFrame[] = [];

  if (mode === "count") {
    const startCounter = passes.length ? latest(events, passes[0].start, counterIn) : latest(events, last, counterIn);
    frames.push({
      event: passes.length ? passes[0].start : 0, line: passes.length ? events[passes[0].start].line : firstLine, ms: MS.start, kind: "start", k: -1, done: 0,
      path: null, counter: startCounter, counted: [], off: false, good: false, early: false, turnips: false,
      caption: letter ? `Sir Wobblesworth holds up his Dance Card: ${plural(card.length, "step")}. How many ${letter}'s?` : `Sir Wobblesworth holds up his Dance Card: how many steps are on it?`
    });
    let counted: number[] = [];
    let before = startCounter;
    for (const { from, to } of framePlan(passes.length)) {
      let off = false;
      let caption = "";
      let lineAt: number | undefined;
      for (let k = from; k <= to; k += 1) {
        const pass = passes[k];
        const ev = passEvent(events, pass, last);
        const after = latest(events, ev, counterIn);
        const added = before !== null && after !== null && after > before;
        if (added) counted = [...counted, k];
        const ch = card[k] ?? "?";
        const name = COUNTER_NAMES.find((n) => typeof events[ev]?.vars?.[n] === "number") ?? "count";
        if (letter) {
          const match = ch === letter;
          const one = an(letter);
          if (match && added) caption = `${ch}: ${one}! ${name} = ${after}.`;
          else if (!match && !added) caption = `${ch}: not ${one}. ${name} stays ${after ?? "?"}.`;
          else if (!match) { caption = `${ch} isn't ${one}, but your code counted it: ${name} = ${after}.`; off = true; }
          else { caption = `${ch} is ${one}, but your code didn't count it: ${name} stays ${after ?? "?"}.`; off = true; }
        } else if (added) caption = `Step ${fmt(k + 1)}: ${ch}. ${name} = ${after}.`;
        else { caption = `Step ${fmt(k + 1)}: ${ch}, but your code didn't count it: ${name} stays ${after ?? "?"}.`; off = true; }
        lineAt = causeLine(events, pass, (vars) => { const c = counterIn(vars); return c !== null && before !== null && c !== before; });
        before = after;
      }
      if (from !== to) caption = `Letters ${fmt(from + 1)}–${fmt(to + 1)}: he reads on. ${before !== null ? `Counted so far: ${before}.` : ""}`.trim();
      frames.push({ event: passEvent(events, passes[to], last), line: lineAt, ms: from !== to ? MS.skip : quick ? MS.quick : MS.step, kind: from !== to ? "skip" : "step", k: to, from: from !== to ? from : undefined, done: to + 1, path: null, counter: before, counted, off, good: false, early: false, turnips: false, caption });
    }
    const done = passes.length;
    const early = walked && returned && !truncated && done < card.length;
    const said = pyText(replay.actual);
    const what = letter ? `${letter}'s` : "steps";
    let caption: string;
    let off = !replay.passed;
    if (replay.error?.message) caption = `The card smudged: ${replay.error.message}`;
    else if (!walked) caption = `Your code said ${said} without reading the card letter by letter, so there's nothing to light up.${replay.passed ? "" : ` The card has ${pyText(replay.expected)} ${what}.`}`;
    else if (truncated) caption = `The card is ${plural(card.length, "step")} long; the replay shows the first ${fmt(done)}. Your code said ${said}${replay.passed ? "." : `, but the card has ${pyText(replay.expected)} ${what}.`}`;
    else if (early) { caption = `Your code said ${said} after ${plural(done, "letter")}, with "${card.slice(done)}" still unread.${replay.passed ? " Right answer here only by luck." : ""}`; off = true; }
    else if (replay.passed) caption = `Card read: ${said} ${what}. return ${said}.`;
    else caption = `Your code said ${said}, but the card has ${pyText(replay.expected)} ${what}.`;
    frames.push({ event: Math.max(0, Math.min(last, events.length - 1)), line: endLine, ms: MS.end, kind: "end", k: done - 1, done, path: null, counter: before, counted, off, good: replay.passed && !early, early, turnips: false, caption, said });
    return { mode, card, letter, truncated, frames };
  }

  // walk / one: his tile is the code's own x / y.
  const given: Tile = mode === "one" ? [args.x as number, args.y as number] : [0, 0];
  const startTile = (passes.length ? latest(events, passes[0].start, posIn) : latest(events, last, posIn)) ?? (mode === "one" || !walked ? given : null);
  let path: Tile[] | null = startTile ? [startTile] : null;
  frames.push({
    event: passes.length ? passes[0].start : 0, line: passes.length ? events[passes[0].start].line : firstLine, ms: MS.start, kind: "start", k: -1, done: 0,
    path, counter: null, counted: [], off: false, good: false, early: false, turnips: false,
    caption: mode === "one" ? `Sir Wobblesworth stands at ${tileText(given)}. One step on the card: ${card}.` : `Sir Wobblesworth wobbles on his doormat at (0, 0). The Dance Card has ${plural(card.length, "step")}.`
  });
  let here = startTile;
  for (const { from, to } of framePlan(passes.length)) {
    let caption = "";
    let off = false;
    let lineAt: number | undefined;
    for (let k = from; k <= to; k += 1) {
      const pass = passes[k];
      const ev = passEvent(events, pass, last);
      const after = latest(events, ev, posIn) ?? here;
      if (after && here) ({ caption, off } = stepCaption(mode, card, k, here, after));
      else caption = `${card[k] ?? "?"}: your code's x and y weren't found.`;
      lineAt = causeLine(events, pass, (vars) => { const p = posIn(vars); return Boolean(p && here && !same(p, here)); });
      if (after && path) path = [...path, after];
      here = after;
    }
    if (from !== to) caption = `Steps ${fmt(from + 1)}–${fmt(to + 1)}: ${plural(to - from + 1, "more step")} of wobbling.${here ? ` Now at ${tileText(here)}.` : ""}`;
    frames.push({ event: passEvent(events, passes[to], last), line: lineAt, ms: from !== to ? MS.skip : quick ? MS.quick : MS.step, kind: from !== to ? "skip" : "step", k: to, from: from !== to ? from : undefined, done: to + 1, path, counter: null, counted: [], off, good: false, early: false, turnips: false, caption });
  }

  // The end tile: a returned (x, y) is where the code says he is; otherwise the last tile his x / y reached.
  const done = passes.length;
  const back = asTile(replay.actual);
  let endTile = here;
  if (back && (mode !== "walk" || typeof replay.actual !== "boolean")) {
    endTile = back;
    if (path && !same(path[path.length - 1], back)) path = [...path, back];
  }
  const said = pyText(replay.actual);
  const early = mode === "walk" && walked && returned && !truncated && done < card.length;
  const home = Boolean(endTile && isHome(endTile));
  const error = replay.error?.message;
  let caption: string;
  let off = !replay.passed;
  const boolCase = typeof replay.expected === "boolean" || typeof replay.actual === "boolean";
  if (error) caption = `He trips: ${error}`;
  else if (!walked) caption = `Your code said ${said} without walking the card step by step, so there's no walk to draw.${replay.passed ? "" : ` The answer is ${pyText(replay.expected)}.`}`;
  else if (!endTile) caption = `Your code said ${said}. Name his position x and y to see him walk.`;
  else if (truncated) caption = `The card is ${plural(card.length, "step")} long; the replay follows the first ${fmt(done)}. Your code said ${said}${replay.passed ? "." : `, but the answer is ${pyText(replay.expected)}.`}`;
  else if (early) {
    caption = `Your code said ${said} after step ${fmt(done)}, with "${card.slice(done)}" still on the card.`;
    caption += replay.passed ? " Right only by luck: a card that passes the doormat and wanders off would get the same answer." : ` The answer is ${pyText(replay.expected)}.`;
    off = true;
  } else if (boolCase) {
    if (replay.passed) caption = home ? `Card finished on his own doormat, (0, 0). return True.` : `Card finished at ${tileText(endTile)}, the turnip patch. return False.`;
    else if (replay.actual === true && !home) caption = `Card finished at ${tileText(endTile)}, in the turnips. Your code said True${endTile[0] === 0 ? `: it only checked x == 0, but y is ${endTile[1]}.` : endTile[1] === 0 ? `: it only checked y == 0, but x is ${endTile[0]}.` : `, but he isn't home.`}`;
    else if (replay.actual === false && home) caption = `Card finished on his own doormat, (0, 0). Your code said False, but he's home.`;
    else caption = `Card finished at ${tileText(endTile)}. Your code said ${said}, but the answer is ${pyText(replay.expected)}.`;
  } else if (replay.passed) caption = home ? `He ends on his doormat. return (0, 0).` : `He ends at ${tileText(endTile)}, in the turnip patch. return ${said}.`;
  else {
    const want = asTile(replay.expected);
    caption = `Your code returned ${said}${want ? `, but the card ends at ${tileText(want)}` : `, but the answer is ${pyText(replay.expected)}`}.`;
  }
  frames.push({
    event: Math.max(0, Math.min(last, events.length - 1)), line: endLine, ms: MS.end, kind: "end", k: done - 1, done, path, counter: null, counted: [],
    caption, off, good: replay.passed && !early, early, turnips: Boolean(walked && endTile && !home && !truncated && !error), said
  });
  return { mode, card, letter, truncated, frames };
}

/** Before the first Run: the example case's card (and starting tile), nothing played, no answer. */
export function dancePreview(input: Record<string, unknown> | undefined): { mode: DanceMode; card: string; letter?: string; start: Tile; caption: string } | null {
  const mode = danceMode(input);
  if (!mode || !input) return null;
  const card = cardOf(mode, input);
  const letter = mode === "count" && typeof input.letter === "string" ? input.letter : undefined;
  const start: Tile = mode === "one" ? [input.x as number, input.y as number] : [0, 0];
  const caption = mode === "count"
    ? `Example card: ${card ? [...card].join(" ") : "blank"}. Run your code to read it with him${letter ? ` and count the ${letter}'s` : ""}.`
    : mode === "one"
      ? `Example: he stands at ${tileText(start)} and the card says ${card}. Run your code to watch the step.`
      : `Example card: ${plural(card.length, "step")}, ${[...card].join(" ")}. Run your code to watch him wobble home (or not).`;
  return { mode, card, letter, start, caption };
}

/** The grid window for one frame: everything walked plus the doormat, at least −2..2, at most GRID_REACH each side of him. */
export function gridWindow(path: Tile[], now: Tile): { x0: number; x1: number; y0: number; y1: number; cut: { left: boolean; right: boolean; up: boolean; down: boolean } } {
  const xs = [0, ...path.map((p) => p[0])];
  const ys = [0, ...path.map((p) => p[1])];
  const span = (lo: number, hi: number, at: number): [number, number] => {
    const a = Math.min(-2, lo);
    const b = Math.max(2, hi);
    if (b - a <= 2 * GRID_REACH) return [a, b];
    // Too wide: centre on him, then slide toward the walked side so no tile is wasted.
    let s = at - GRID_REACH;
    let e = at + GRID_REACH;
    if (s < a) { e += a - s; s = a; }
    if (e > b) { s -= e - b; e = b; }
    return [s, e];
  };
  const [x0, x1] = span(Math.min(...xs), Math.max(...xs), now[0]);
  const [y0, y1] = span(Math.min(...ys), Math.max(...ys), now[1]);
  return { x0, x1, y0, y1, cut: { left: Math.min(...xs) < x0, right: Math.max(...xs) > x1, down: Math.min(...ys) < y0, up: Math.max(...ys) > y1 } };
}

/** Card tiles to draw: all of them, or a window around `at` with folded counts either side. */
export function cardWindow(length: number, at: number): { from: number; to: number; before: number; after: number } {
  if (length <= CARD_FOLD) return { from: 0, to: length - 1, before: 0, after: 0 };
  const centre = Math.max(0, Math.min(length - 1, at));
  let from = Math.max(0, centre - 5);
  let to = Math.min(length - 1, from + 11);
  from = Math.max(0, to - 11);
  return { from, to, before: from, after: length - 1 - to };
}

/** The scene in words: the caption first, then where he is (aria-label). */
export function describeDance(scene: Pick<DanceScene, "mode" | "card" | "letter">, frame: DanceFrame): string {
  const total = scene.card.length;
  const progress = frame.kind === "start" ? "" : ` Card: ${fmt(frame.done)} of ${plural(total, "step")} read.`;
  if (scene.mode === "count") return `${frame.caption}${progress}${frame.counter !== null ? ` Counted: ${frame.counter}.` : ""}`;
  const now = frame.path?.[frame.path.length - 1];
  const where = now ? ` Sir Wobblesworth is at ${now[0]}, ${now[1]}${isHome(now) ? ", on his doormat" : frame.turnips ? ", in the turnip patch" : ""}.` : "";
  return `${frame.caption}${where}${progress}`;
}
