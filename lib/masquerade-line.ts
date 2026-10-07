/**
 * The Masquerade Line (Tutorial Island · the Masquerade Ball): the replay scene's state, read from the real timeline.
 *
 * The guests stand in one line, one letter-mask each (the string), and Lady Featherwhistle's tally book is the
 * player's own dict (`book`, tracked by the runner). Strings don't record `read` events, so the frames come from the
 * code's loops as the runner recorded them (line events carry vars as they were BEFORE the line ran):
 * - pass 1 = the loop whose iterations change the book: one frame per guest, the book after that guest;
 * - pass 2 = the next loop after it: one frame per guest looked up, `book[mask]` from the recorded book;
 * - no book (e.g. looking only ahead with `s[i] not in s[i + 1:]`): one frame per guest the code stood at.
 * The end frame draws what the code returned. Only there, and only when the answer is wrong, the true tallies point
 * at the copy (decision 7a). Long lines fold (decision 8a, same 24 rule as the Spun Vault row) and pass 1 plays fast
 * (decision 9a). Pure module (unit-tested); the component is components/replay/masquerade-line.tsx.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";

/** Lines up to this many guests draw every guest; longer lines squash the stretch already walked (as the vault row). */
export const LINE_ALL_GUESTS_MAX = 24;
/** A pass with more guests than this keeps the first and last FOLD_KEEP guests as frames and folds the middle into one. */
export const PASS_FRAMES_MAX = 40;
export const FOLD_KEEP = 12;
/** Names the player's tally book may go by (tracked by the runner). The first dict found wins. */
export const BOOK_NAMES = ["book", "count", "masks"] as const;

export type MasqKind = "start" | "fill" | "write" | "look" | "visit" | "count" | "fold" | "end";
export type MasqFrame = {
  /** Timeline event this frame shows (vars). */
  event: number;
  /** Editor line that made this step's change. */
  line?: number;
  kind: MasqKind;
  /** 1 = filling the book, 2 = looking for a 1, 0 = one walk with no book. */
  pass: 0 | 1 | 2;
  /** The guest the code is at (null on start/end/fold). */
  guest: number | null;
  /** The player's book after this step (null: the code keeps no book). */
  book: Record<string, unknown> | null;
  /** Quest 2: the book is one count for one mask. */
  single: boolean;
  /** Key written this step (green) and key read this step (sapphire). */
  hot: string | null;
  look: string | null;
  /** Guests counted in pass 1 so far (0..n). */
  counted: number;
  /** Guests the code looked at in pass 2 / the no-book walk, so far. */
  seen: number[];
  /** Guests on the player's `found` list (Quest 5) or matched by the count (Quest 2). */
  marked: number[];
  /** End frame: what the code returned and, only when wrong, where it went wrong (true tallies). */
  winner: number | null;
  copies: number[];
  missed: number | null;
  /** End frame: the code's return value. */
  returned?: unknown;
  /** Fold frame: the guests it stands for. */
  fold: { from: number; to: number } | null;
  caption: string;
  /** The code did something else than the rule (caption says "Your code…"). */
  off: boolean;
  good: boolean;
  /** Duration at 1×. */
  ms: number;
};

export type MasqCase = { guests: string; mask: string | null; mode: "first" | "tally" | "found" | "count" };

/**
 * The guests (and Quest 2's mask) of a replay case or example input; null when the case isn't a line of masks.
 * `s` = the boss (first one of a kind); `guests` + `mask` = Quest 2's count; `guests` alone = Quest 3's tally (a dict
 * back) or Quest 5's found list (a list back), told apart by the expected (or else the returned) value.
 */
export function masqCase(input: Record<string, unknown> | undefined, expected?: unknown, actual?: unknown): MasqCase | null {
  if (!input) return null;
  const guests = typeof input.s === "string" ? input.s : typeof input.guests === "string" ? input.guests : null;
  if (guests === null) return null;
  const mask = typeof input.mask === "string" ? input.mask : null;
  const shape = expected ?? actual;
  const mode = mask !== null ? "count" : typeof input.s === "string" ? "first" : Array.isArray(shape) ? "found" : "tally";
  return { guests, mask, mode };
}

/** The case of a recorded replay. */
export function masqCaseOf(replay: ReplayCase): MasqCase | null {
  return masqCase(replay.arguments as Record<string, unknown> | undefined, replay.expected, replay.actual);
}

export const U = (mask: string) => mask.toUpperCase();
const isBook = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const asGuest = (value: unknown, n: number) => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < n ? value : null);

export function bookIn(vars: Record<string, unknown> | undefined): Record<string, unknown> | null {
  if (!vars) return null;
  for (const name of BOOK_NAMES) if (isBook(vars[name])) return vars[name] as Record<string, unknown>;
  return null;
}

/** The true tallies of a line (end frame of a wrong answer only). */
export function trueTally(guests: string): Record<string, number> {
  const book: Record<string, number> = {};
  for (const mask of guests) book[mask] = (book[mask] ?? 0) + 1;
  return book;
}

type Loop = { depth: number; header: number; first: number; starts: number[]; spans: Array<[number, number]>; end: number };

/** Call depth of every event (a call event sits inside the function it starts; a return event too). */
function depths(events: TimelineEvent[]): number[] {
  let depth = 0;
  return events.map((e) => {
    if (e.kind === "call") { depth += 1; return depth; }
    if (e.kind === "return") { const d = depth; depth = Math.max(0, depth - 1); return d; }
    return depth;
  });
}

/**
 * The loops the code ran, from the recording: a loop header is a line the code jumps BACK to (same function, same
 * depth). Each iteration starts where the header is followed by the body's first line; it ends just before the next
 * header visit (whose vars show the state after the body) or where the code left the function.
 */
function findLoops(events: TimelineEvent[], last: number): Loop[] {
  const depth = depths(events);
  const prevLine: number[] = [];
  const headers = new Map<string, { depth: number; header: number }>();
  const lastAt = new Map<number, number>();
  for (let i = 0; i < last; i += 1) {
    const e = events[i];
    // A call starts a fresh function frame at its depth; a return ends it.
    if (e.kind === "call" || e.kind === "return") { lastAt.delete(depth[i]); continue; }
    if (e.kind !== "line" || !e.line) continue;
    const before = lastAt.get(depth[i]);
    prevLine[i] = before ?? -1;
    if (before !== undefined && (events[before].line ?? 0) > e.line) headers.set(`${depth[i]}:${e.line}`, { depth: depth[i], header: e.line });
    lastAt.set(depth[i], i);
  }
  const loops: Loop[] = [];
  for (const { depth: d, header } of headers.values()) {
    const visits: number[] = [];
    for (let i = 0; i < last; i += 1) if (events[i].kind === "line" && events[i].line === header && depth[i] === d) visits.push(i);
    if (!visits.length) continue;
    const nextLine = (from: number) => {
      for (let j = from + 1; j < last; j += 1) {
        if (depth[j] < d) return null;
        if (depth[j] === d && events[j].kind === "line") return j;
      }
      return null;
    };
    const firstBody = nextLine(visits[0]);
    if (firstBody === null) continue;
    const body = events[firstBody].line;
    const starts: number[] = [];
    const spans: Array<[number, number]> = [];
    let end = visits[visits.length - 1];
    visits.forEach((v, k) => {
      const j = nextLine(v);
      if (j === null || events[j].line !== body) { end = v; return; }
      // The iteration runs until the next header visit, or until the code leaves this function (a return or a crash).
      let close = k + 1 < visits.length ? visits[k + 1] : last - 1;
      for (let x = j; x <= close; x += 1) if (x > j && (depth[x] < d || (events[x].kind === "return" && depth[x] === d))) { close = x; break; }
      starts.push(j);
      spans.push([v, close]);
      end = close;
    });
    if (starts.length) loops.push({ depth: d, header, first: visits[0], starts, spans, end });
  }
  return loops.sort((a, b) => a.first - b.first);
}

/**
 * A loop that ran only once never jumps back, so it has no header to find: fall back to new values of `i` after
 * event `from` (each one a guest), as long as they're valid guests.
 */
function loopByIndex(events: TimelineEvent[], from: number, last: number, n: number): Loop | null {
  const starts: number[] = [];
  let prev: number | null = null;
  for (let j = Math.max(1, from); j < last; j += 1) {
    if (events[j].kind !== "line") continue;
    const i = asGuest(events[j].vars?.i, n);
    if (i !== null && i !== prev) starts.push(j);
    if (i !== null) prev = i;
  }
  if (!starts.length) return null;
  const spans: Array<[number, number]> = starts.map((j, k) => [j - 1, k + 1 < starts.length ? starts[k + 1] - 1 : last - 1]);
  return { depth: 0, header: events[starts[0] - 1]?.line ?? -1, first: starts[0] - 1, starts, spans, end: last - 1 };
}

/** The vars at the event that closes a span: the header visit after the body (vars = after the body ran). */
function varsAt(events: TimelineEvent[], at: number, floor = 0): Record<string, unknown> | undefined {
  for (let i = Math.min(at, events.length - 1); i >= floor; i -= 1) if (events[i].vars) return events[i].vars;
  return undefined;
}
function bookAt(events: TimelineEvent[], at: number): Record<string, unknown> | null {
  for (let i = Math.min(at, events.length - 1); i >= 0; i -= 1) {
    const found = bookIn(events[i].vars);
    if (found) return found;
  }
  return null;
}
/** The last body line that ran in a span: the line that made this step's change (or the return). */
function actionLine(events: TimelineEvent[], [from, to]: [number, number], header: number): number | undefined {
  let found: number | undefined;
  for (let i = from + 1; i <= Math.min(to, events.length - 1); i += 1) {
    const e = events[i];
    if (e.kind !== "line" || !e.line || e.line === header) continue;
    found = e.line;
  }
  return found ?? events[from]?.line;
}

const MS = { start: 1300, fill: 1300, write: 480, look: 1100, uniq: 1500, visit: 1000, count: 650, fold: 900, end: 2000 } as const;

function frame(base: Partial<MasqFrame> & Pick<MasqFrame, "event" | "kind" | "pass" | "caption" | "ms">): MasqFrame {
  return { line: undefined, guest: null, book: null, single: false, hot: null, look: null, counted: 0, seen: [], marked: [], winner: null, copies: [], missed: null, fold: null, off: false, good: false, ...base };
}

/** Keep the first and last FOLD_KEEP frames of a long pass; the middle becomes one fold frame (state at its end). */
function foldPass(frames: MasqFrame[], what: string): MasqFrame[] {
  if (frames.length <= PASS_FRAMES_MAX) return frames;
  const head = frames.slice(0, FOLD_KEEP);
  const tail = frames.slice(frames.length - FOLD_KEEP);
  const middle = frames.slice(FOLD_KEEP, frames.length - FOLD_KEEP);
  const lastMid = middle[middle.length - 1];
  const from = middle[0].guest ?? FOLD_KEEP;
  const to = lastMid.guest ?? from + middle.length - 1;
  const fold = { ...lastMid, kind: "fold" as const, guest: null, hot: null, look: null, fold: { from, to }, caption: `Guests ${from} to ${to}: ${what} (${middle.length} guests, skipped ahead).`, off: false, ms: MS.fold };
  return [...head, fold, ...tail];
}

const word = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const showBook = (book: Record<string, unknown>) => {
  const entries = Object.entries(book);
  return entries.length ? `{${entries.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")}}` : "{}";
};

/**
 * Frames for one replay: the line before anyone is counted, pass 1 (or the one walk), pass 2, then the end.
 * Returns null when the case isn't a line of masks (Quest 1's words, Quest 4's sentence keep the generic replay).
 */
export function buildMasqFrames(replay: ReplayCase): MasqFrame[] | null {
  const kase = masqCaseOf(replay);
  if (!kase) return null;
  const s = kase.guests;
  const n = s.length;
  const events = replay.events ?? [];
  const outcome = events.findIndex((e) => e.kind === "outcome");
  const last = outcome >= 0 ? outcome : events.length;
  const lastEvent = Math.max(0, last - 1);
  const loops = findLoops(events, last);
  const hasBook = kase.mode !== "count" && events.slice(0, last).some((e) => bookIn(e.vars));
  const firstLine = events.find((e) => e.kind === "line")?.line;
  const frames: MasqFrame[] = [];
  let book: Record<string, unknown> | null = hasBook ? {} : null;
  let counted = 0;
  let seen: number[] = [];
  let marked: number[] = [];

  const opening = kase.mode === "count"
    ? `${word(n, "guest stands", "guests stand")} in line. Lady Featherwhistle wants to know how many wear ${U(kase.mask ?? "?")}.`
    : `${word(n, "guest stands", "guests stand")} in line, one mask each.${hasBook ? " Lady Featherwhistle opens her tally book." : ""}`;
  frames.push(frame({ event: 0, line: firstLine, kind: "start", pass: hasBook ? 1 : 0, book: hasBook ? {} : null, single: kase.mode === "count", caption: opening, ms: MS.start }));

  // Pass 1: the first loop whose iterations change the book.
  let lookFrom = 0;
  if (hasBook) {
    const bookLoop = loops.find((loop) => loop.spans.some(([a, b]) => !same(bookAt(events, a), bookAt(events, b))));
    if (bookLoop) {
      const pass: MasqFrame[] = [];
      bookLoop.spans.forEach((span, k) => {
        const before = bookAt(events, span[0]) ?? {};
        const after = bookAt(events, span[1]) ?? before;
        const start = varsAt(events, bookLoop.starts[k]);
        const guest = asGuest(start?.i, n) ?? (k < n ? k : null);
        const mask = guest !== null ? s[guest] : typeof start?.mask === "string" ? start.mask : "?";
        const changed = Object.keys(after).find((key) => !same(after[key], before[key])) ?? null;
        const value = changed !== null ? after[changed] : undefined;
        const was = changed !== null ? before[changed] : undefined;
        let caption: string;
        if (changed === null) caption = `Guest ${guest ?? k} wears ${U(mask)}. Your code left the book as it was.`;
        else if (changed !== mask) caption = `Guest ${guest ?? k} wears ${U(mask)}, but your code wrote book["${changed}"] = ${JSON.stringify(value)}.`;
        else if (value === 1 && was === undefined) caption = `Guest ${guest ?? k} wears ${U(mask)}. A new mask: book["${mask}"] = 1.`;
        else if (typeof value === "number" && typeof was === "number" && value === was + 1) caption = `Guest ${guest ?? k} wears ${U(mask)}. Copied! book["${mask}"] is now ${value}.`;
        else caption = `Guest ${guest ?? k} wears ${U(mask)}. Your code writes book["${mask}"] = ${JSON.stringify(value)}.`;
        counted = Math.max(counted, (guest ?? k) + 1);
        book = after;
        pass.push(frame({ event: span[1], line: actionLine(events, span, bookLoop.header), kind: "write", pass: 1, guest: guest ?? k, book: after, hot: changed, counted, caption, off: changed === null || changed !== mask, ms: MS.write }));
      });
      frames.push(...foldPass(pass, "the book keeps filling"));
      lookFrom = bookLoop.end;
    } else {
      // No loop jumped back: one guest (the loop ran once), or a book filled in one go (Counter(s), dict comprehension).
      let prev: Record<string, unknown> = {};
      for (let at = 1; at < last; at += 1) {
        const now = bookIn(events[at].vars);
        if (!now || same(now, prev)) continue;
        const changed = Object.keys(now).filter((key) => !same(now[key], prev[key]));
        const key = changed[0];
        if (changed.length === 1 && now[key] === 1 && prev[key] === undefined && counted < n && s[counted] === key) {
          frames.push(frame({ event: at, line: events[at - 1].line, kind: "write", pass: 1, guest: counted, book: now, hot: key, counted: counted + 1, caption: `Guest ${counted} wears ${U(key)}. A new mask: book["${key}"] = 1.`, ms: MS.write }));
          counted += 1;
        } else {
          counted = n;
          frames.push(frame({ event: at, line: events[at - 1].line, kind: "fill", pass: 1, book: now, counted, caption: `The tally book fills in one go: ${showBook(now)}.`, ms: MS.fill }));
        }
        prev = now;
        book = now;
        lookFrom = at;
      }
    }
  }

  // Pass 2 (or the one walk, or Quest 2's count): the first loop after the book is full.
  const walk = kase.mode === "tally" ? undefined : loops.find((loop) => loop.first >= lookFrom && !(hasBook && loops.find((l) => l.first < lookFrom && l.end > loop.first))) ?? loopByIndex(events, lookFrom, last, n) ?? undefined;
  if (walk) {
    const pass: MasqFrame[] = [];
    walk.spans.forEach((span, k) => {
      const start = varsAt(events, walk.starts[k]);
      const guest = asGuest(start?.i, n) ?? (k < n ? k : null);
      if (guest === null) return;
      const mask = s[guest];
      const line = actionLine(events, span, walk.header);
      const after = varsAt(events, span[1]);
      if (kase.mode === "count") {
        const before = typeof start?.count === "number" ? start.count : 0;
        const now = typeof after?.count === "number" ? after.count : before;
        if (now !== before) marked = [...marked, guest];
        seen = [...seen, guest];
        const want = kase.mask ?? "";
        const caption = now !== before
          ? `Guest ${guest} wears ${U(mask)}. ${mask === want ? "A match!" : "Your code counts it anyway:"} count is now ${now}.`
          : `Guest ${guest} wears ${U(mask)}. ${mask === want ? `Your code didn't count it: count stays ${now}.` : `Not ${U(want)}. Walk on.`}`;
        pass.push(frame({ event: span[1], line, kind: "count", pass: 0, guest, book: { [want]: now }, single: true, hot: now !== before ? want : null, seen, marked, caption, off: (now !== before) !== (mask === want), ms: MS.count }));
        return;
      }
      seen = [...seen, guest];
      if (hasBook && book) {
        const nowBook = bookAt(events, span[1]) ?? book;
        const value = nowBook[mask];
        const foundNow = Array.isArray(after?.found) ? (after!.found as unknown[]).filter((x): x is number => asGuest(x, n) !== null) : marked;
        const added = foundNow.length > marked.length;
        marked = foundNow;
        const tail = kase.mode === "found"
          ? added ? ` found.append(${guest}): guest ${guest} goes on the list.` : value === 1 ? " Your code didn't add them to found." : " Copied. Next!"
          : value === 1 ? " Nobody copied this mask!" : " Copied. Next!";
        const caption = `Pass 2, guest ${guest}: the book says ${U(mask)} = ${value === undefined ? "nothing" : JSON.stringify(value)}.${tail}`;
        const uniq = value === 1;
        pass.push(frame({ event: span[1], line, kind: "look", pass: 2, guest, book: nowBook, look: mask, counted, seen, marked, caption, ms: uniq ? MS.uniq : MS.look }));
      } else {
        const moved = events[span[1]]?.kind === "line" && events[span[1]].line === walk.header && k < walk.spans.length - 1;
        pass.push(frame({ event: span[1], line, kind: "visit", pass: 0, guest, seen, caption: `Your code stands at guest ${guest}, mask ${U(mask)}.${moved ? " It moves on." : ""}`, ms: MS.visit }));
      }
    });
    frames.push(...foldPass(pass, kase.mode === "count" ? "the count walks on" : hasBook ? "looked up the same way" : "your code walks on"));
  }

  // The end: what the code returned. Only a wrong answer uses the true tallies, to point at where it went wrong.
  const got = replay.actual;
  const want = replay.expected;
  const passed = replay.passed;
  const error = replay.error?.message;
  const retLine = [...events.slice(0, last)].reverse().find((e) => e.kind === "line")?.line;
  const truth = trueTally(s);
  const lastShown = frames[frames.length - 1];
  const finalBook = hasBook ? bookAt(events, lastEvent) ?? book : null;
  let caption: string;
  let winner: number | null = null;
  let copies: number[] = [];
  let missed: number | null = null;
  const truncated = replay.summary?.truncated && outcome < 0 ? " (The line was too long to film to the end.)" : "";
  if (error) caption = `Your code dropped the tray: ${error}`;
  else if (kase.mode === "count") caption = passed ? `count = ${JSON.stringify(got)}: ${word(Number(got), "guest wears", "guests wear")} ${U(kase.mask ?? "")}.` : `Your code counted ${JSON.stringify(got)}, but ${word(truth[kase.mask ?? ""] ?? 0, "guest wears", "guests wear")} ${U(kase.mask ?? "")}.`;
  else if (kase.mode === "tally") caption = passed ? `The tally book is full: ${showBook(got as Record<string, unknown>)}. One walk counted every mask.` : `Your book says ${isBook(got) ? showBook(got) : JSON.stringify(got)}, but the line has ${showBook(want as Record<string, unknown>)}.`;
  else if (kase.mode === "found") {
    const list = Array.isArray(got) ? (got as unknown[]).filter((x): x is number => asGuest(x, n) !== null) : [];
    if (Array.isArray(got)) marked = list;
    caption = passed ? `found = ${JSON.stringify(got)}: ${list.length ? "the guests nobody copied." : "everyone was copied."}` : `Your code found ${JSON.stringify(got)}, but the one-of-a-kind guests are ${JSON.stringify(want)}.`;
    if (!passed) copies = list.filter((g) => truth[s[g]] !== 1);
  } else if (passed) {
    winner = asGuest(got, n);
    caption = winner !== null ? `Guest ${winner} wins the Prize of Originality (a slightly better chair). return ${winner}.` : `Everyone was copied. return -1, and Lady Featherwhistle goes to lie down.`;
  } else if (asGuest(got, n) !== null) {
    winner = got as number;
    const mask = s[winner];
    copies = [...s].map((c, j) => (c === mask && j !== winner ? j : -1)).filter((j) => j >= 0);
    const nearest = copies.reduce((a, b) => (Math.abs(b - winner!) < Math.abs(a - winner!) ? b : a), copies[0]);
    const others = copies.length === 1 ? `guest ${copies[0]} wears` : copies.length <= 3 ? `guests ${copies.join(", ")} wear` : `guest ${nearest} and ${copies.length - 1} more wear`;
    const answer = want === -1 ? "Everyone came in pairs, so the answer is -1." : asGuest(want, n) !== null ? `The first one of a kind is guest ${String(want)}.` : `The answer is ${JSON.stringify(want)}.`;
    if (copies.length) caption = `Your code crowned guest ${winner} (${U(mask)}), but ${others} ${U(mask)} too… ${answer}`;
    else {
      missed = asGuest(want, n);
      caption = missed !== null ? `Your code crowned guest ${winner} (${U(mask)}). Nobody copied that mask, but guest ${missed} came first.` : `Your code crowned guest ${winner} (${U(mask)}), but the answer is ${JSON.stringify(want)}.`;
    }
  } else {
    missed = asGuest(want, n);
    caption = got === -1 && missed !== null ? `Your code returned -1, but nobody copied guest ${missed}'s mask (${U(s[missed])}).` : `Your code returned ${JSON.stringify(got)}, but the answer is ${JSON.stringify(want)}.`;
  }
  caption += truncated;
  // The one walk stops where the code returned: say so on the guest it stopped at.
  if (lastShown.kind === "visit" && lastShown.guest !== null && lastShown.guest === got) lastShown.caption += ` It stops here: return ${String(got)}.`;
  frames.push(frame({
    event: lastEvent, line: retLine, kind: "end", pass: lastShown.pass, book: finalBook, single: kase.mode === "count", counted, seen: lastShown.seen, marked,
    winner, copies, missed, caption, off: !passed, good: passed, ms: MS.end, returned: error ? undefined : got,
    ...(kase.mode === "count" ? { book: { [kase.mask ?? ""]: typeof got === "number" ? got : lastShown.book?.[kase.mask ?? ""] ?? 0 } } : {})
  }));
  return frames;
}

/** What the line draws, left to right: guests, and (past 24) squashed stretches of guests. */
export type LineItem = { kind: "guest"; index: number } | { kind: "stretch"; from: number; to: number; walked: boolean };

/**
 * Up to 24 guests: everyone. Longer lines (decision 8a, the Spun Vault rule): the guests around the one the code is
 * at, the guests the end frame points at, and the first few; the stretch already walked squashes into one box, and
 * so does the stretch still waiting.
 */
export function lineLayout(n: number, frame: MasqFrame | null): LineItem[] {
  if (n <= LINE_ALL_GUESTS_MAX) return Array.from({ length: n }, (_, index) => ({ kind: "guest" as const, index }));
  const shown = new Set<number>();
  const add = (a: number, b: number) => { for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i += 1) shown.add(i); };
  const at = frame?.guest ?? (frame?.fold ? frame.fold.to : frame?.kind === "end" ? (frame.seen.length ? frame.seen[frame.seen.length - 1] : frame.counted - 1) : -1);
  if (at < 0) add(0, 11);
  else { add(at - 3, at + 8); add(0, 0); }
  const nearest = frame && frame.winner !== null && frame.copies.length ? frame.copies.reduce((a, b) => (Math.abs(b - frame.winner!) < Math.abs(a - frame.winner!) ? b : a)) : null;
  for (const g of [frame?.winner, frame?.missed, nearest]) if (typeof g === "number") add(g, g);
  for (const g of (frame?.marked ?? []).slice(-6)) add(g, g);
  const walkedTo = frame ? Math.max(frame.counted, frame.seen.length ? Math.max(...frame.seen) + 1 : 0) : 0;
  const items: LineItem[] = [];
  const stretch = (from: number, to: number) => {
    if (to < from) return;
    // Split at the walked frontier so a stretch is either all walked or all waiting.
    if (from < walkedTo && to >= walkedTo) { items.push({ kind: "stretch", from, to: walkedTo - 1, walked: true }); items.push({ kind: "stretch", from: walkedTo, to, walked: false }); return; }
    items.push({ kind: "stretch", from, to, walked: to < walkedTo });
  };
  let prev = -1;
  for (const i of [...shown].sort((a, b) => a - b)) {
    if (i > prev + 1) stretch(prev + 1, i - 1);
    items.push({ kind: "guest", index: i });
    prev = i;
  }
  stretch(prev + 1, n - 1);
  return items;
}

/** One guest's look on a frame (the component turns these into classes). */
export function guestState(index: number, mask: string, frame: MasqFrame | null) {
  if (!frame) return { cur: false, counted: false, copied: false, uniq: false, win: false, bad: false, twin: false, missed: false, passed: false, marked: false };
  const end = frame.kind === "end";
  const lookedUp = frame.pass === 2 && frame.book !== null && frame.seen.includes(index);
  const value = frame.book?.[mask];
  const marked = frame.marked.includes(index);
  return {
    cur: frame.guest === index,
    counted: frame.pass === 1 && frame.kind !== "end" && index < frame.counted && frame.guest !== index,
    copied: lookedUp && value !== 1 && !marked,
    uniq: (lookedUp && value === 1) || (marked && !frame.single) || (end && frame.good && frame.winner === index),
    win: end && frame.good && frame.winner === index,
    bad: end && !frame.good && frame.winner === index,
    twin: end && frame.copies.includes(index),
    missed: end && frame.missed === index,
    passed: frame.pass === 0 && !end && frame.seen.includes(index) && frame.guest !== index,
    marked: frame.single && marked
  };
}

/** Before the first Run: the example's line (and Quest 2's mask), an empty book, no answer. */
export function masqPreview(input: Record<string, unknown> | undefined, expected?: unknown): MasqCase | null {
  return masqCase(input, expected);
}

/** The scene in words (aria-label and screen-reader caption say the same as the picture). */
export function describeMasq(frame: MasqFrame, guests: string): string {
  const passName = frame.pass === 1 ? "Pass 1, filling the book." : frame.pass === 2 ? "Pass 2, looking for a 1." : frame.single ? "One walk, counting one mask." : "One walk, no book.";
  const entries = frame.book ? Object.entries(frame.book).map(([k, v]) => `${U(k)} ${JSON.stringify(v)}`).join(", ") : null;
  const book = frame.single ? `Count: ${entries}.` : entries === null ? "No tally book in your code." : `Tally book: ${entries || "empty"}.`;
  return `${passName} ${frame.caption} ${book} Line of ${guests.length} guests.`;
}

/** The vars line under the caption, from the recorded values. */
export function masqVars(frame: MasqFrame, kase: MasqCase): string {
  const s = kase.guests;
  if (frame.kind === "end") return frame.returned === undefined ? "" : `return ${JSON.stringify(frame.returned)}`;
  if (frame.guest === null) return frame.book ? (frame.single ? `count = ${JSON.stringify(Object.values(frame.book)[0])}` : `book = ${showBook(frame.book)}`) : "";
  const g = frame.guest;
  const mask = s[g];
  if (frame.kind === "write") return `mask = "${mask}" · ${frame.hot !== null ? `book["${frame.hot}"] = ${JSON.stringify(frame.book?.[frame.hot])}` : "book unchanged"}`;
  if (frame.kind === "look") return `i = ${g} · mask = "${mask}" · book["${mask}"] = ${JSON.stringify(frame.book?.[mask])}`;
  if (frame.kind === "count") return `g = "${mask}" · count = ${JSON.stringify(Object.values(frame.book ?? {})[0])}`;
  return `i = ${g} · s[i] = "${mask}"`;
}
