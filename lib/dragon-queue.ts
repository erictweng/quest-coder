/**
 * Marigold's Queue (Tutorial Island · the Picky Dragon): the replay scene's state, read from the real timeline.
 *
 * One row per villager's chest, pouches counted one by one, Marigold's eye on the richest chest so far. Frames come
 * only from the recording: a `read` of `accounts[k]` (or `totals[k]`) = chest k steps up; every change of the player's
 * `total` = a pouch counted (editor line = the line that ran just before the change); after a chest's last pouch, one
 * compare frame (did the player's `richest` change?). Vars on an event are the values BEFORE that line ran. The scene
 * draws the code's own numbers, so a `total` that is never reset is drawn carried over (ember) and the caption says
 * "Your code…"; the true chest sums only mark where it went wrong. Pure module (unit-tested); the component is
 * components/replay/dragon-queue.tsx.
 *
 * Modes (from the case's arguments): "pick" = the boss (accounts → richest total), "list" = Quest 4 (accounts → the
 * list of totals, no eye), "count" = Quest 2 (one chest), "shiny" = Quest 3 (given totals, the eye walks, no pouches).
 */
import type { ReplayCase, TimelineEvent } from "./game-types";

export type QueueMode = "pick" | "list" | "count" | "shiny";
export type QueueKind = "start" | "pouch" | "chest" | "compare" | "store" | "end";

export type QueueFrame = {
  /** Timeline event this frame shows (vars). */
  event: number;
  /** Editor line that caused this step's change. */
  line?: number;
  kind: QueueKind;
  /** Row being counted (-1: none yet). */
  chest: number;
  /** Pouches counted so far, per row. */
  counted: number[];
  /** The code's total for each row once it started counting (null: not counted yet). */
  totals: (number | null)[];
  /** What `total` already held when a row's first pouch went in, if not 0 (the code never reset it). */
  carried: (number | null)[];
  /** The code's `richest` (null: not recorded). */
  richest: number | null;
  /** Row Marigold's eye is on (-1: none yet). */
  eye: number;
  /** The code's `total` now (null: not recorded). */
  total: number | null;
  /** Quest 4: the code's `totals` list now. */
  list: number[] | null;
  /** Story caption; the scene's aria-label says the same. */
  caption: string;
  /** The code did something the rule wouldn't (caption says "Your code…"). */
  mismatch: boolean;
  /** End frame: what the code returned. */
  got?: unknown;
  passed?: boolean;
  /** Duration at 1×. */
  ms: number;
};

export const VILLAGERS = ["Bertha", "Old Tom", "Wyn", "Gus", "Mabel", "Fen", "Ida", "Pip"];
export const villager = (k: number) => (k < VILLAGERS.length ? VILLAGERS[k] : `Villager ${k + 1}`);
/** More chests than this: only the current and richest rows are drawn, plus a "+N chests" row. */
export const ROW_LIMIT = 8;
/** More pouches than this in the whole queue: one frame per chest instead of one per pouch. */
export const POUCH_FRAME_LIMIT = 40;
/** Whole replay at 1× stays under this (big hidden cases on a failed Submit). */
const TOTAL_MS = 45_000;
const MS = { start: 1300, firstPouch: 1400, pouch: 1000, compare: 1500, chest: 1200, end: 1800 } as const;

const isNumberList = (value: unknown): value is number[] => Array.isArray(value) && value.every((item) => typeof item === "number");
const isQueue = (value: unknown): value is number[][] => Array.isArray(value) && value.every(isNumberList);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const num = (value: unknown): number | null => (typeof value === "number" ? value : null);

/** The queue a case draws: one list of pouches per row (Quest 3: one given total per row, no pouches). */
export function queueOf(input: Record<string, unknown> | undefined): { mode: QueueMode; rows: number[][]; given: number[] | null; expected?: unknown } | null {
  if (!input) return null;
  if (isQueue(input.accounts)) return { mode: "pick", rows: input.accounts, given: null };
  if (isNumberList(input.chest)) return { mode: "count", rows: [input.chest], given: null };
  if (isNumberList(input.totals)) return { mode: "shiny", rows: input.totals.map(() => []), given: input.totals };
  return null;
}

export function queueMode(replay: ReplayCase): QueueMode | null {
  const found = queueOf(replay.arguments as Record<string, unknown> | undefined);
  if (!found) return null;
  // Quest 4 hands back the list of totals, the boss just the richest one.
  if (found.mode === "pick" && Array.isArray(replay.expected)) return "list";
  return found.mode;
}

/** "3, 2, 1" (long lists cut short, for captions and the vars line). */
export function short(values: number[], max = 8): string {
  return values.length > max ? `${values.slice(0, max).join(", ")}, … (${values.length})` : values.join(", ");
}

type State = { chest: number; counted: number[]; totals: (number | null)[]; carried: (number | null)[]; richest: number | null; eye: number; total: number | null; list: number[] | null };

/**
 * Frames for one replay: the queue, one frame per pouch the code counted, one compare (or store) per chest, then the
 * end. Returns null when the case isn't a queue case (Quest 1 keeps the generic replay).
 */
export function buildQueueFrames(replay: ReplayCase): QueueFrame[] | null {
  const mode = queueMode(replay);
  if (!mode) return null;
  const args = replay.arguments as Record<string, unknown>;
  const queue = queueOf(args)!;
  const rows = queue.rows;
  const given = queue.given;
  const events = replay.events ?? [];
  const outcomeAt = events.findIndex((e) => e.kind === "outcome");
  const last = outcomeAt >= 0 ? outcomeAt : events.length - 1;
  const readName = mode === "shiny" ? "totals" : mode === "count" ? null : "accounts";
  const tracksRichest = events.some((e) => e.vars && typeof e.vars.richest === "number");
  const perPouch = mode !== "shiny" && sum(rows.map((r) => r.length)) <= POUCH_FRAME_LIMIT;

  const st: State = { chest: mode === "count" ? 0 : -1, counted: rows.map(() => 0), totals: rows.map(() => null), carried: rows.map(() => null), richest: null, eye: -1, total: null, list: null };
  const frames: QueueFrame[] = [];
  const push = (frame: Omit<QueueFrame, keyof State>) => frames.push({ ...frame, chest: st.chest, counted: [...st.counted], totals: [...st.totals], carried: [...st.carried], richest: st.richest, eye: st.eye, total: st.total, list: st.list ? [...st.list] : null });
  const firstLine = events.find((e) => e.kind === "line")?.line;
  const startCaption = mode === "count" ? `One chest, ${rows[0].length} pouches. Count them for Marigold, one by one.`
    : mode === "shiny" ? `${rows.length} chests, already counted. Marigold's eye goes to the richest.`
    : `${rows.length} villagers queue at Marigold's cave with their chests.${mode === "pick" ? " She'll take only the richest." : ""}`;
  push({ event: 0, line: firstLine, kind: "start", caption: startCaption, mismatch: false, ms: MS.start });

  // Per chest: where its count started, the last pouch, and how `richest` moved.
  let segmentStart = 0;
  let lastAdd = -1;
  let richestAtStart: number | null = null;
  let crownedLine: number | undefined;
  let assignLine: number | undefined;
  let assignRan = false;
  let crowned = false;
  let outerHeader: number | undefined;
  let innerHeader: number | undefined;
  let prevRichest: number | undefined;

  /** The first line after the chest's last pouch that isn't a loop header (the `if`, or the `append`). */
  const afterCountLine = (to: number) => {
    for (let j = Math.max(lastAdd, segmentStart) + 1; j < to; j += 1) {
      const e = events[j];
      if (e.kind === "line" && e.line && e.line !== innerHeader && e.line !== outerHeader) return e.line;
    }
    return undefined;
  };

  const closeChest = (at: number) => {
    const k = st.chest;
    if (k < 0 || mode === "count") return;
    const name = villager(k);
    const truth = given ? given[k] : sum(rows[k]);
    const t = given ? given[k] : st.totals[k];
    const rowOff = !given && t !== null && t !== truth;
    let prefix = "";
    if (!perPouch && !given) {
      prefix = t === null ? `${name}: ${rows[k].length} pouches. ` : `${name}: ${rows[k].length} pouch${rows[k].length === 1 ? "" : "es"}, total = ${t}${st.carried[k] !== null ? ` (your total started at ${st.carried[k]}, not 0)` : ""}. `;
    }
    if (mode === "list") {
      const list = st.list ? ` totals = [${short(st.list)}].` : "";
      const caption = rowOff ? `${prefix}Your code's total for ${name}'s chest is ${t}; the pouches add up to ${truth}.${list}` : t === null ? `${prefix}${name}'s chest is done.${list}` : `${prefix}${name}'s chest: ${t} coins.${list}`;
      push({ event: Math.max(0, at - 1), line: afterCountLine(at) ?? outerHeader, kind: perPouch ? "store" : "chest", caption: caption.trim(), mismatch: rowOff || st.carried[k] !== null, ms: perPouch ? MS.compare : MS.chest });
      return;
    }
    const before = richestAtStart;
    const now = st.richest;
    const eyeName = st.eye >= 0 ? `${villager(st.eye)}'s` : "no";
    let caption: string;
    let mismatch = rowOff || st.carried[k] !== null;
    let line: number | undefined;
    if (!tracksRichest || now === null) {
      caption = t === null ? `Marigold looks at ${name}'s chest.` : `Marigold looks at ${name}'s chest: ${t} coins.`;
      line = afterCountLine(at);
    } else if (crowned) {
      line = crownedLine;
      const was = before ?? 0;
      if (t !== null && t > was && now === t) caption = `${t} > ${was}! New richest. Marigold's eye slides to ${name}'s chest.`;
      else if (t !== null && t <= was) { caption = `Your code moved her eye to ${name}'s chest, but ${t} is not MORE than ${was}.`; mismatch = true; }
      else { caption = `Your code set richest to ${now}, but ${name}'s chest holds ${t ?? "?"}.`; mismatch = true; }
    } else if (assignRan && t !== null && t === now) {
      // A tie that still ran the "new richest" line (>= instead of >): the eye moves, as the code did.
      line = assignLine;
      st.eye = k;
      caption = `Your code moved her eye on a tie: ${t} is not MORE than ${now}.`;
      mismatch = true;
    } else {
      line = afterCountLine(at);
      if (t === null) caption = `Marigold looks at ${name}'s chest.${st.eye >= 0 ? ` Her eye stays on ${eyeName} chest.` : ""}`;
      else if (t === now) caption = `${t} is not MORE than ${now}… "I'm loyal." Her eye stays on ${eyeName} chest.`;
      else if (t < now) caption = `${t} < ${now}. Marigold doesn't even look up.${st.eye >= 0 ? ` ${villager(st.eye)}'s chest keeps her eye.` : ""}`;
      else { caption = `${t} > ${now}, but your code didn't make it the richest.`; mismatch = true; }
    }
    if (rowOff && !caption.startsWith("Your code")) caption += ` Your code's total for ${name} is ${t}; the pouches hold ${truth}.`;
    push({ event: Math.max(0, at - 1), line: line ?? outerHeader, kind: perPouch || given ? "compare" : "chest", caption: `${prefix}${caption}`, mismatch, ms: perPouch || given ? MS.compare : MS.chest });
  };

  const openChest = (k: number, at: number) => {
    st.chest = k;
    segmentStart = at;
    lastAdd = at;
    richestAtStart = st.richest;
    crowned = false;
    assignRan = false;
  };

  // The lines that count coins into `total` (every change that isn't a reset to 0). Each time one of them runs while a
  // chest is up is one pouch, even a pouch of 0 coins that doesn't change the number.
  const addLines = new Set<number>();
  {
    let prev: number | undefined;
    let lastLine: number | undefined;
    for (let i = 0; i <= last && i < events.length; i += 1) {
      const e = events[i];
      const tv = num(e.vars?.total);
      if (tv !== null) {
        if (tv !== 0 && tv !== prev && lastLine !== undefined) addLines.add(lastLine);
        prev = tv;
      }
      if (e.kind === "line" && e.line) lastLine = e.line;
    }
  }
  let pending: { cause: number; old: number } | null = null;
  let lastLineSeen: number | undefined;

  const countPouch = (i: number, cause: number, old: number, tv: number) => {
    const k = st.chest;
    const n = st.counted[k];
    const delta = tv - old;
    const pouch = rows[k][n];
    const rest = rows[k].slice(n);
    const name = villager(k);
    const who = mode === "count" ? "The chest" : `${name}'s chest`;
    // A whole chest at once: `total = sum(chest)` (no carry-over), or every pouch added on top of what was there.
    const assigned = n === 0 && delta !== pouch && tv === sum(rows[k]);
    const addedAll = !assigned && n === 0 && rest.length > 1 && delta !== pouch && delta === sum(rest);
    const carried = !assigned && n === 0 && old !== 0;
    if (carried) st.carried[k] = old;
    st.counted[k] = assigned || addedAll ? rows[k].length : n + 1;
    st.totals[k] = tv;
    st.total = tv;
    lastAdd = i;
    let caption: string;
    let mismatch = carried;
    if (assigned) caption = rest.length > 1 ? `${who} counted in one go: ${rest.join(" + ")} = ${tv}.` : `${mode === "count" ? "The chest" : `${name} steps up`}: total = ${tv}.`;
    else if (addedAll) caption = `${who} counted in one go: ${old} + ${rest.join(" + ")} = ${tv}.`;
    else if (n === 0 && mode !== "count") caption = carried ? `${name} steps up, but total still says ${old} from before: ${old} + ${pouch ?? delta} = ${tv}.` : `${name} steps up. Fresh count: 0 + ${pouch ?? delta} = ${tv}.`;
    else if (n === 0) caption = carried ? `Pouch 1: total already says ${old}: ${old} + ${pouch ?? delta} = ${tv}.` : `Pouch 1: 0 + ${pouch ?? delta} = ${tv}.`;
    else caption = `Pouch ${n + 1}: ${old} + ${pouch ?? delta} = ${tv}.`;
    if (carried) caption += mode === "count" ? " Your code didn't start from 0." : " Your code never set it back to 0.";
    if (!assigned && !addedAll && pouch === undefined) { caption = `Your code added ${delta} more, but ${mode === "count" ? "the" : `${name}'s`} chest has no pouch left.`; mismatch = true; }
    else if (!assigned && !addedAll && delta !== pouch) { caption += ` Your code added ${delta}; the pouch holds ${pouch}.`; mismatch = true; }
    if (perPouch) push({ event: i, line: cause, kind: "pouch", caption, mismatch, ms: n === 0 ? MS.firstPouch : MS.pouch });
  };

  for (let i = 0; i <= last && i < events.length; i += 1) {
    const e: TimelineEvent = events[i];
    const vars = e.vars ?? {};
    const tv = num(vars.total);
    // An adding line ran just before: its result shows on the next line event's vars.
    if (pending && e.kind === "line") {
      if (tv !== null && st.chest >= 0) countPouch(i, pending.cause, pending.old, tv);
      pending = null;
    }
    if (readName && e.kind === "read" && e.ref?.name === readName && !e.offEnd && typeof e.ref.index === "number" && e.ref.index !== st.chest && e.ref.index < rows.length) {
      closeChest(i);
      openChest(e.ref.index, i);
      outerHeader ??= e.line;
      if (given) st.total = given[e.ref.index];
    }
    if (e.kind === "outcome") break;
    const cause = i > 0 ? events[i - 1].line : e.line;
    // `richest` (vars are BEFORE the line ran, so a change shows on the event after the line that made it).
    const r = num(vars.richest);
    if (r !== null) {
      if (prevRichest !== undefined && r !== prevRichest && st.chest >= 0) {
        st.eye = st.chest;
        crowned = true;
        crownedLine = cause;
        assignLine ??= cause;
      }
      st.richest = r;
      prevRichest = r;
    }
    // The "new richest" line ran for this chest (a tie with >= moves her eye in closeChest, as the code did).
    if (e.kind === "line" && assignLine !== undefined && e.line === assignLine && i > lastAdd && st.chest >= 0) assignRan = true;
    if (isNumberList(vars.totals) && mode === "list") st.list = vars.totals;
    if (given) continue;
    if (tv !== null) st.total = tv;
    if (e.kind === "line" && e.line && addLines.has(e.line) && st.chest >= 0) {
      if (st.counted[st.chest] === 0 && lastLineSeen !== undefined && lastLineSeen !== e.line) innerHeader ??= lastLineSeen;
      pending = { cause: e.line, old: tv ?? 0 };
    }
    if (e.kind === "line" && e.line) lastLineSeen = e.line;
  }
  const lastShown = st.chest;
  // A recording cut short (too long to film) leaves its last chest half counted: no compare for it.
  if (outcomeAt >= 0 && !replay.error) closeChest(outcomeAt);

  // The end: what the code returned, against the true answer.
  const got = replay.actual;
  const want = replay.expected;
  const passed = replay.passed;
  const error = replay.error?.message;
  const truncated = Boolean(replay.summary?.truncated) || outcomeAt < 0;
  const carriedAny = st.carried.some((c) => c !== null);
  const fmt = (v: unknown) => (isNumberList(v) ? `[${short(v)}]` : String(v));
  let caption: string;
  if (error) caption = `The coins spilled: ${error}`;
  else if (mode === "count") caption = passed ? `The chest holds ${fmt(got)} coins.` : `Your code returned ${fmt(got)}, but the pouches add up to ${fmt(want)}.`;
  else if (mode === "list") caption = passed ? `Marigold reads the list: [${short(got as number[])}]. Every chest counted.` : `Your code returned ${fmt(got)}, but the chests hold [${short(want as number[])}].`;
  else caption = passed ? `Marigold takes ${st.eye >= 0 && !truncated ? `${villager(st.eye)}'s` : "the richest"} chest: ${fmt(got)} coins. "Ooh. Now we're talking."` : `You told Marigold ${fmt(got)}, but the richest chest holds ${fmt(want)}. She squints at her claws.`;
  if (!passed && !error && carriedAny) caption += " Each chest kept counting on top of the last one: total never went back to 0.";
  if (truncated && mode !== "count" && lastShown >= 0 && lastShown < rows.length - 1) caption = `The queue is too long to film: the replay stops at chest ${lastShown + 1} of ${rows.length}. ${caption}`;
  const returnLine = [...events.slice(0, Math.max(0, last))].reverse().find((e) => e.kind === "line" && e.line)?.line;
  st.chest = -1;
  push({ event: Math.max(0, last), line: replay.error?.line ?? returnLine, kind: "end", caption, mismatch: !passed, got, passed, ms: MS.end });

  // Big queues: keep the whole film under ~45 s at 1×.
  const total = frames.reduce((a, f) => a + f.ms, 0);
  if (total > TOTAL_MS) {
    const scale = TOTAL_MS / total;
    for (const f of frames) f.ms = Math.max(300, Math.round(f.ms * scale));
  }
  return frames;
}

/** Before the first Run: the example's queue, nothing counted, no answer. */
export function queuePreview(input: Record<string, unknown> | undefined): { mode: QueueMode; rows: number[][]; given: number[] | null; caption: string } | null {
  const found = queueOf(input);
  if (!found) return null;
  const caption = found.mode === "count" ? `Example chest: ${found.rows[0].length} pouches. Run your code to watch the count, pouch by pouch.`
    : found.mode === "shiny" ? `Example: ${found.rows.length} counted chests. Run your code to watch Marigold's eye.`
    : `Example queue: ${found.rows.length} chests. Run your code to watch Marigold's queue get counted, pouch by pouch.`;
  return { ...found, caption };
}

/** Rows drawn for a frame: all of them, or (more than ROW_LIMIT) the current and richest rows plus a "+N chests" count. */
export function visibleRows(count: number, frame: Pick<QueueFrame, "chest" | "eye"> | null): { rows: number[]; folded: number } {
  if (count <= ROW_LIMIT) return { rows: [...Array(count).keys()], folded: 0 };
  const keep = new Set<number>();
  if (frame && frame.chest >= 0) keep.add(frame.chest);
  if (frame && frame.eye >= 0) keep.add(frame.eye);
  if (!keep.size) keep.add(0);
  const rows = [...keep].sort((a, b) => a - b);
  return { rows, folded: count - rows.length };
}

/** The scene in words (aria-label and the screen-reader caption say the same as the picture). */
export function describeQueue(frame: QueueFrame, mode: QueueMode, given: number[] | null): string {
  const totals = frame.totals.map((t, k) => (given ? given[k] : t));
  const counted = totals.map((t, k) => (t === null ? null : `${villager(k)} ${t}`)).filter(Boolean);
  const chests = mode === "count" ? (totals[0] === null ? "Nothing counted yet." : `Counted so far: ${totals[0]}.`) : counted.length ? `Chest totals: ${counted.join(", ")}${counted.length < totals.length ? `; ${totals.length - counted.length} not counted yet` : ""}.` : "No chest counted yet.";
  const eye = (mode === "pick" || mode === "shiny") && frame.eye >= 0 ? ` Marigold's eye is on ${villager(frame.eye)}'s chest.` : "";
  return `${frame.caption} ${chests}${eye}`;
}
