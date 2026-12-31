/**
 * Grizzle's Cauldron (Tutorial Island · the Numerology Goblin): the replay scene's state, read from the real timeline.
 *
 * The number sits in the cauldron as digit tiles; the stew (the player's running `total`) sits below as chips, newest
 * first, the way % 10 peels digits off the right. Line events carry vars as they were BEFORE the line ran, so a change
 * seen at event i was made by the line that ran just before it. From those changes:
 *   - a number var (num / n) becoming itself // 10 is a SNIP (the peeked digit is the old value % 10);
 *   - `total` going up is an ADD to the stew; one digit frame = one snip + its add (either order);
 *   - `total` dropping to 0 is a fresh stew; num jumping to the stew (num = total) is a POUR;
 *   - `count` going up (Quest 5) is the code counting the digit it just peeked.
 * A wrong solution is drawn as the code made it; captions say "Your code…" where it differs from the rule.
 * Pure module (unit-tested); the component is components/replay/goblin-cauldron.tsx.
 */
import type { ReplayCase, TimelineEvent } from "./game-types";
import { pythonText } from "./python-value.ts";

/** Which picture a challenge gets, by its function name (the runner records it on the call event). */
export type CauldronKind = "peek" | "snip" | "stew" | "divide" | "spell";
export const CAULDRON_KINDS: Record<string, CauldronKind> = {
  last_digit: "peek",
  drop_last_digit: "snip",
  digit_sum: "stew",
  count_digits: "divide",
  add_digits: "spell"
};

export type StewChip = { value: number; /** Added this frame. */ fresh: boolean; /** Left over from the last round (total not reset). */ stale: boolean };
export type DigitMark = { counted: boolean; /** The code counted a digit that doesn't divide, or skipped one that does. */ off: boolean };

export type CauldronFrame = {
  /** Timeline event this frame shows (vars). */
  event: number;
  /** Editor line that made this frame's change. */
  line?: number;
  kind: "start" | "digit" | "pour" | "other" | "end";
  /** The var drawn in the cauldron (num, or the player's working copy n). */
  name: string;
  /** Its value now (null: the code returned something that isn't a number). */
  value: number | null;
  /** Digits snipped off this round, in place order (struck through after the live digits). */
  snipped: string;
  /** The digit peeked this frame (gold), or null. */
  peeked: number | null;
  /** Stew chips, newest first; null when the code has no `total`. */
  chips: StewChip[] | null;
  total: number | null;
  round: number;
  /** 9875 → 29 → 11 → 2 as far as the code got. */
  history: number[];
  /** Quest 5: one mark per digit of num (left to right), set once the code has peeked it. */
  marks?: Array<DigitMark | null>;
  /** Quest 5: which tile was peeked this frame (index into num's digits). */
  peekIndex?: number | null;
  count?: number | null;
  /** Quest 5: the copy being snipped (n), as the code left it this frame. */
  copy?: { name: string; value: number } | null;
  /** End frame: what the code returned. */
  returned?: unknown;
  /** End frame look: gold lucky digit, ember outline (still too many digits / wrong), or plain. */
  outcome?: "lucky" | "bad" | "plain";
  caption: string;
  /** The code did something other than the rule this frame (caption in ember). */
  off: boolean;
  /** Duration at 1×. */
  ms: number;
};

/** More frames than this (a stew that never stops) fold into the end frame. 10-digit cases stay well under it. */
export const MAX_FRAMES = 30;
const MS = { start: 1400, digit: 1100, pour: 1400, other: 1100, end: 1800 } as const;
const NUMBER_NAMES = ["num", "n"] as const;

const digitSum = (value: number) => String(Math.abs(value)).split("").reduce((sum, d) => sum + Number(d), 0);
const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nothing = (value: number) => (value === 0 ? "nothing" : String(value));
const rounds = (count: number) => (count === 1 ? "one round" : `${count} rounds`);

/** The kind for a function name, or null (e.g. Quest 4's tax form keeps the generic replay). */
export function cauldronKind(entrypoint: string | undefined | null): CauldronKind | null {
  if (!entrypoint) return null;
  const bare = entrypoint.split(".").pop() ?? entrypoint;
  return CAULDRON_KINDS[bare] ?? null;
}

function startOf(args: Record<string, unknown> | undefined): { name: string; value: number } | null {
  if (!args) return null;
  for (const name of NUMBER_NAMES) {
    const value = args[name];
    if (isNum(value) && Number.isInteger(value) && value >= 0) return { name, value };
  }
  return null;
}

/** The editor line that ran just before event i (the line whose effect event i's vars show). */
function causeLine(events: TimelineEvent[], i: number): number | undefined {
  for (let k = i - 1; k >= 0; k -= 1) if (events[k].kind === "line" && events[k].line) return events[k].line;
  return events[i]?.line;
}

/**
 * Frames for one replay of a Numerology Goblin challenge. Returns null when the case isn't drawable here
 * (an unknown function, such as Quest 4's tax form, or no whole number in the arguments).
 */
export function buildCauldronFrames(replay: ReplayCase): CauldronFrame[] | null {
  const events = replay.events ?? [];
  const kind = cauldronKind(events.find((e) => e.kind === "call")?.fn);
  const start = startOf(replay.arguments as Record<string, unknown> | undefined);
  if (!kind || !start) return null;
  const outcomeAt = events.findIndex((e) => e.kind === "outcome");
  const last = outcomeAt >= 0 ? outcomeAt : Math.max(0, events.length - 1);
  const firstLine = events.findIndex((e) => e.kind === "line");
  const hasTotal = kind !== "divide" && events.some((e) => isNum(e.vars?.total));
  // No `total` but digits got snipped: the stew row asks for the name. No snips at all (one digit, the secret): empty pot.
  const snips = events.some((e, i) => i > 0 && NUMBER_NAMES.some((key) => isNum(e.vars?.[key]) && isNum(events[i - 1].vars?.[key]) && (events[i - 1].vars?.[key] as number) > 0 && e.vars?.[key] === Math.floor((events[i - 1].vars?.[key] as number) / 10)));
  const stewKnown = hasTotal || !snips;
  const startDigits = String(start.value);

  // Live state, drawn into each frame.
  let name = start.name;
  let value = start.value;
  let snipped = "";
  let round = 1;
  let roundStart = start.value;
  const history = [start.value];
  let chips: StewChip[] = [];
  let total: number | null = null;
  let count: number | null = null;
  const marks: Array<DigitMark | null> = kind === "divide" ? startDigits.split("").map(() => null) : [];
  let peeks = 0;
  let resetSincePour = true;
  let staleTold = false;
  type PendingAdd = { d: number; line?: number; stale: number | null };
  let pendingAdd = null as PendingAdd | null;
  let pendingSnip = null as { key: string; from: number; to: number; line?: number } | null;
  let copy: { name: string; value: number } | null = null;
  let snipLast = true;
  let counted = false;
  let folded = false;

  const frames: CauldronFrame[] = [];
  const snap = (extra: Partial<CauldronFrame> & Pick<CauldronFrame, "event" | "kind" | "caption">): CauldronFrame => ({
    line: undefined, name, value, snipped, peeked: null, chips: stewKnown && kind !== "divide" ? chips.map((chip) => ({ ...chip })) : null, total, round,
    history: [...history], marks: kind === "divide" ? marks.map((mark) => (mark ? { ...mark } : null)) : undefined,
    peekIndex: kind === "divide" ? null : undefined, count: kind === "divide" ? count : undefined, copy: kind === "divide" ? copy : undefined, off: false, ms: MS[extra.kind], ...extra
  });
  const push = (frame: CauldronFrame) => {
    if (frames.length >= MAX_FRAMES - 1) { folded = true; return; }
    frames.push(frame);
  };

  const startCaption = {
    spell: start.value >= 10 ? `${start.value} gold goes into the cauldron. "Ugh. Far too many digits. Very unlucky."` : `${start.value} gold goes into the cauldron. Only one digit. Lucky already?`,
    stew: `${start.value} goes into the cauldron. Time for a digit stew.`,
    divide: `Grizzle checks each digit of ${start.value}: does it divide ${start.value}?`,
    peek: `${start.value} gold in the cauldron. Grizzle peeks at the last coin.`,
    snip: `${start.value} gold in the cauldron. Snip claws ready.`
  }[kind];
  frames.push(snap({ event: Math.max(0, firstLine), line: firstLine >= 0 ? events[firstLine].line : undefined, kind: "start", caption: startCaption }));

  /** One digit frame: the snip and/or the add the code has made since the last one. */
  const flush = (at: number) => {
    if (!pendingSnip && !pendingAdd) return;
    const snip = pendingSnip;
    const add = pendingAdd;
    pendingSnip = null;
    pendingAdd = null;
    chips = chips.map((chip) => ({ ...chip, fresh: false }));
    if (add) {
      if (add.stale !== null && chips.length === 0) chips = [{ value: add.stale, fresh: false, stale: true }];
      chips = [{ value: add.d, fresh: true, stale: false }, ...chips];
    }
    let caption = "";
    let off = false;
    let peeked: number | null = null;
    let peekIndex: number | null = null;
    if (snip) {
      const digit = snip.from % 10;
      const cut = `Snip! ${snip.from} → ${nothing(snip.to)}.`;
      peeked = digit;
      if (kind === "divide") {
        if (snip.key !== start.name) copy = { name: snip.key, value: snip.to };
        peekIndex = startDigits.length - 1 - peeks;
        const remainder = digit === 0 ? null : start.value % digit;
        const divides = remainder === 0;
        const rest = remainder === null ? "can't be worked out (no dividing by 0)" : `is ${remainder}`;
        if (peekIndex >= 0) marks[peekIndex] = { counted, off: counted !== divides };
        if (counted && divides) caption = `Peek: ${digit}. ${start.value} % ${digit} == 0, so it divides (count ${count}). ${cut}`;
        else if (!counted && !divides) caption = `Peek: ${digit}. ${start.value} % ${digit} ${rest}: it doesn't divide. ${cut}`;
        else if (counted) { off = true; caption = `Your code counted ${digit}, but ${start.value} % ${digit} ${rest}. ${cut}`; }
        else { off = true; caption = `Your code skipped ${digit}, but ${start.value} % ${digit} == 0. ${cut}`; }
        counted = false;
      } else {
        snipped = String(digit) + snipped;
        value = snip.to;
        if (!hasTotal) caption = `Peek: ${digit}. ${cut} (Name your running total total to see the stew.)`;
        else if (!add) { off = true; caption = `${cut} Your code didn't add the ${digit} to the stew.`; }
        else if (add.d !== digit) { off = true; caption = `Your code added ${add.d} to the stew, but the last digit of ${snip.from} is ${digit}. ${cut}`; }
        else caption = `Peek: ${digit} into the stew (total ${total}). ${cut}`;
      }
      peeks += 1;
    } else if (add) {
      caption = `${add.d} into the stew (total ${total}).`;
    }
    if (add && add.stale !== null && !staleTold) {
      staleTold = true;
      off = true;
      caption = `Your stew still holds ${add.stale} from the last round: total wasn't set back to 0. ${caption}`;
    }
    // The editor shows whichever change ran last.
    const line = snipLast ? snip?.line ?? add?.line : add?.line ?? snip?.line;
    push(snap({ event: at, line, kind: "digit", caption, off, peeked, peekIndex }));
  };

  let prev: Record<string, unknown> = { ...(events[0]?.vars ?? {}) };
  for (let i = 1; i < last && !folded; i += 1) {
    const vars = events[i].vars;
    if (!vars) continue;
    const line = causeLine(events, i);

    // The stew.
    if (hasTotal && isNum(vars.total) && vars.total !== prev.total) {
      const before = isNum(prev.total) ? prev.total : null;
      const now = vars.total;
      if (now === 0) {
        flush(i);
        chips = [];
        resetSincePour = true;
      } else if (before === null || now > before) {
        const d = now - (before ?? 0);
        const stale = before !== null && before !== 0 && !resetSincePour && chips.length === 0 ? before : null;
        const waiting = pendingAdd as PendingAdd | null;
        pendingAdd = waiting ? { ...waiting, d: waiting.d + d, line } : { d, line, stale };
        snipLast = false;
      }
      total = now;
      if (pendingSnip && pendingAdd) flush(i);
    }

    // Quest 5's count.
    if (isNum(vars.count) && vars.count !== prev.count) {
      if (isNum(prev.count) && vars.count === prev.count + 1) counted = true;
      count = vars.count;
    }

    // The number in the cauldron (num, or a working copy n).
    for (const key of NUMBER_NAMES) {
      const now = vars[key];
      const before = prev[key];
      if (!isNum(now) || now === before) continue;
      const other = key === "num" ? vars.n : vars.num;
      if (isNum(before) && before > 0 && now === Math.floor(before / 10)) {
        // A snip. Switching to the var being snipped (a copy) starts its digits fresh.
        if (pendingSnip) flush(i);
        if (kind !== "divide" && key !== name) { flush(i); name = key; value = before; snipped = ""; }
        pendingSnip = { key, from: before, to: now, line };
        snipLast = true;
        if (kind === "divide" || !hasTotal || pendingAdd) flush(i);
        // Adding a 0 leaves total unchanged, so the timeline shows no add: the 0 goes in with its snip.
        else if (before % 10 === 0) { pendingAdd = { d: 0, line, stale: null }; snipLast = true; flush(i); }
        continue;
      }
      if (isNum(other) && now === other) {
        // A copy (n = num): the working number, no frame of its own.
        if (kind !== "divide") { flush(i); name = key; value = now; snipped = ""; roundStart = now; }
        continue;
      }
      if (kind === "spell" && (hasTotal ? now === total : now === digitSum(roundStart))) {
        flush(i);
        history.push(now);
        name = key;
        value = now;
        snipped = "";
        const from = roundStart;
        roundStart = now;
        const more = now >= 10;
        const again = more ? `Still ${String(now).length} digits. Again!` : "One digit left!";
        const caption = hasTotal ? `Pour the stew back in: ${key} = ${now}. ${again}` : `The stew in one go: ${String(from).split("").join(" + ")} = ${now}. ${key} = ${now}. ${again}`;
        chips = chips.map((chip) => ({ ...chip, fresh: false }));
        push(snap({ event: i, line, kind: "pour", caption }));
        chips = [];
        if (more) round += 1;
        resetSincePour = false;
        continue;
      }
      if (key === name && kind !== "divide") {
        flush(i);
        value = now;
        snipped = "";
        push(snap({ event: i, line, kind: "other", caption: `Your code set ${key} to ${now}.`, off: true }));
      }
    }
    prev = { ...vars };
  }
  if (!folded) flush(last);

  // The end: what the code returned.
  const got = replay.actual;
  const want = replay.expected;
  const passed = replay.passed;
  const stirred = frames.some((f) => f.kind === "digit" || f.kind === "pour");
  const returnAt = [...events.keys()].reverse().find((k) => k < last && events[k].line && (events[k].kind === "return" || events[k].kind === "line"));
  let caption: string;
  let outcome: CauldronFrame["outcome"] = passed ? "lucky" : "bad";
  let endValue: number | null = isNum(got) ? got : null;
  let endSnipped = "";
  let endChips: StewChip[] | null = stewKnown && kind !== "divide" ? [] : null;
  if (replay.status === "loop_guard" || folded) {
    caption = folded
      ? `The spell never stopped: Grizzle stirred until the runner stepped in (showing the first ${frames.length - 1} steps).`
      : "The spell never stopped: Grizzle stirred until the runner stepped in.";
    endValue = value;
    endSnipped = snipped;
    outcome = "bad";
  } else if (replay.error?.message) {
    caption = `The cauldron boiled over: ${replay.error.message}`;
    endValue = value;
    endSnipped = snipped;
    outcome = "bad";
  } else if (kind === "spell") {
    if (passed) caption = !stirred ? (start.value >= 10 ? "Grizzle's secret: no stirring needed." : `${start.value} already has one digit: it's its own lucky number.`) : `One digit left: ${String(got)}, your lucky number. "Grizzle keeps the rest. Somehow."`;
    else if (isNum(got) && got >= 10) {
      const done = history.length - 1;
      caption = done > 0
        ? `Your code returned ${got}: still ${String(got).length} digits. The spell stopped after ${rounds(done)} (${history.join(" → ")}); it has to go again while num >= 10.`
        : `Your code returned ${got}: still ${String(got).length} digits. The spell has to go again while num >= 10.`;
    } else caption = `Your code returned ${pythonText(got)}, but the lucky number is ${pythonText(want)}.`;
  } else if (kind === "stew") {
    caption = passed ? `Every digit is in the stew: total = ${String(got)}.` : `Your code returned ${pythonText(got)}, but the digits of ${start.value} add up to ${pythonText(want)}.`;
    endValue = value;
    endSnipped = snipped;
    endChips = hasTotal ? chips.map((chip) => ({ ...chip, fresh: false })) : null;
    outcome = passed ? "plain" : "bad";
  } else if (kind === "divide") {
    caption = passed ? `${String(got)} of the digits of ${start.value} divide it.` : `Your code returned ${pythonText(got)}, but ${pythonText(want)} of the digits of ${start.value} divide it.`;
    endValue = start.value;
    outcome = passed ? "plain" : "bad";
  } else if (kind === "peek") {
    caption = passed ? `Peek! The last coin of ${start.value} is ${String(got)}: n % 10.` : `Your code returned ${pythonText(got)}, but the last digit of ${start.value} is ${pythonText(want)}.`;
    endValue = start.value;
    outcome = passed ? "plain" : "bad";
  } else {
    caption = passed ? `Snip! ${start.value} → ${String(got)}: n // 10.` : `Your code returned ${pythonText(got)}, but snipping the last digit off ${start.value} leaves ${pythonText(want)}.`;
    if (passed) { endValue = Math.floor(start.value / 10); endSnipped = startDigits.slice(-1); outcome = "plain"; }
    else endValue = start.value;
  }
  frames.push(snap({
    event: last, line: returnAt !== undefined ? events[returnAt].line : undefined, kind: "end", caption, off: !passed,
    value: endValue, snipped: endSnipped, peeked: kind === "peek" && passed ? start.value % 10 : null, chips: endChips, returned: got, outcome
  }));
  return frames;
}

/** Before the first Run: the example case's number, nothing played yet (never the answer). */
export function cauldronPreview(entrypoint: string | undefined, input: Record<string, unknown> | undefined): { kind: CauldronKind; name: string; value: number; caption: string } | null {
  const kind = cauldronKind(entrypoint);
  const start = startOf(input);
  if (!kind || !start) return null;
  const caption = {
    spell: `Example: ${start.value} gold in the cauldron. Run your code to watch Grizzle shrink it, digit by digit.`,
    stew: `Example: ${start.value} in the cauldron. Run your code to watch the digit stew.`,
    divide: `Example: ${start.value}. Run your code to watch Grizzle check each digit.`,
    peek: `Example: ${start.value} gold in the cauldron. Run your code to watch Grizzle peek.`,
    snip: `Example: ${start.value} gold in the cauldron. Run your code to watch Grizzle snip.`
  }[kind];
  return { kind, name: start.name, value: start.value, caption };
}

/** The scene in words: the aria-label says the caption plus what the picture shows. */
export function describeFrame(frame: CauldronFrame): string {
  const parts = [frame.caption];
  if (frame.value === null) parts.push(`Your code returned ${pythonText(frame.returned)}.`);
  else parts.push(`In the cauldron: ${frame.name} = ${frame.value}${frame.snipped ? `, snipped ${frame.snipped.split("").join(", ")}` : ""}.`);
  if (frame.chips) parts.push(frame.chips.length ? `Stew, newest first: ${frame.chips.map((chip) => chip.value).join(" + ")} = ${frame.chips.reduce((sum, chip) => sum + chip.value, 0)}.` : "Stew: empty.");
  if (frame.marks && frame.value !== null) {
    const digits = String(frame.value);
    const checked = frame.marks.map((mark, i) => (mark ? `${digits[i]} ${mark.counted ? "counted" : "not counted"}` : null)).filter(Boolean);
    parts.push(`Checked: ${checked.length ? checked.join(", ") : "none yet"}.`);
  }
  if (frame.history.length > 1) parts.push(`So far: ${frame.history.join(" → ")}.`);
  return parts.join(" ");
}
