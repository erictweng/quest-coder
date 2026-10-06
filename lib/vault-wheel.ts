/**
 * The Spun Vault's wheel: chests on a carousel seen from above, gate at the bottom, row index 0 at the gate and
 * increasing clockwise. Pure geometry + replay state so the component stays a thin SVG renderer (unit-tested).
 */
import type { TimelineEvent } from "./game-types";

/** Up to this many chests are drawn one by one; bigger vaults draw a plain ring with ticks. */
export const WHEEL_MAX_CHESTS = 24;

export type WheelState = {
  lo: number | null;
  mid: number | null;
  hi: number | null;
  /** Distinct chests opened so far (one lockpick each), oldest first. */
  opened: number[];
  /** The chest being read at this step, if any. */
  reading: number | null;
  /** Chest index the code returned, shown once the outcome is reached. */
  found: number | null;
};

/** [x, y] for chest `i` of `n` on a circle of radius `r`, gate (i = 0) at the bottom, clockwise. */
export function wheelPoint(i: number, n: number, r: number): [number, number] {
  const t = ((i / n) * 360 + 180) * (Math.PI / 180);
  return [round(Math.sin(t) * r), round(-Math.cos(t) * r)];
}

/** SVG arc path covering chests i0..i1 (inclusive), clockwise. */
export function wheelArc(i0: number, i1: number, n: number, r: number): string {
  const [x0, y0] = wheelPoint(i0 - 0.5, n, r);
  const [x1, y1] = wheelPoint(i1 + 0.5, n, r);
  const span = ((i1 - i0 + 1) / n) * 360;
  if (span >= 359.9) return `M ${round(-r)} 0 A ${r} ${r} 0 1 1 ${r} 0 A ${r} ${r} 0 1 1 ${round(-r)} 0`;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${span > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

/** Index of the last chest before the seam (where the numbers drop), or -1 for an unspun vault. */
export function seamAfter(values: number[]): number {
  for (let i = 0; i < values.length - 1; i += 1) if (values[i] > values[i + 1]) return i;
  return -1;
}

const asIndex = (value: unknown, n: number) => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < n ? value : null);

/**
 * Wheel state after replay event `cursor`: lanterns from the latest lo / mid / hi variables, every distinct
 * chest read so far, and the returned chest once the outcome event is reached.
 */
export function wheelStateAt(events: TimelineEvent[], cursor: number, n: number, actual?: unknown): WheelState {
  const opened: number[] = [];
  const seen = new Set<number>();
  let vars: Record<string, unknown> = {};
  let reading: number | null = null;
  let done = false;
  for (let i = 0; i <= cursor && i < events.length; i += 1) {
    const event = events[i];
    if (event.vars) vars = { ...vars, ...event.vars };
    reading = null;
    if (event.kind === "read" && !event.offEnd && typeof event.ref?.index === "number") {
      const index = event.ref.index;
      reading = index;
      if (!seen.has(index)) { seen.add(index); opened.push(index); }
    }
    if (event.kind === "outcome") done = true;
  }
  return {
    lo: asIndex(vars.lo, n),
    mid: asIndex(vars.mid, n),
    hi: asIndex(vars.hi, n),
    opened,
    reading,
    found: done ? asIndex(actual, n) : null
  };
}

/** Chests the code can still rule in: lo..hi when both are known, otherwise all of them. */
export function stillPossible(state: Pick<WheelState, "lo" | "hi">, n: number): number {
  if (state.lo === null || state.hi === null) return n;
  return Math.max(0, state.hi - state.lo + 1);
}

/** Plain-language summary for screen readers and the caption under the wheel. */
export function describeWheel(n: number, target: unknown, state: WheelState | null, limit?: number): string {
  const find = typeof target === "number" ? ` Find #${target}.` : "";
  if (!state) return `Vault of ${n} chests, all closed.${find}${limit ? ` ${limit} lockpicks.` : ""}`;
  const lanterns = [state.lo !== null ? `lo ${state.lo}` : "", state.mid !== null ? `mid ${state.mid}` : "", state.hi !== null ? `hi ${state.hi}` : ""].filter(Boolean).join(", ");
  const picks = limit ? `${state.opened.length} of ${limit} lockpicks used.` : `${state.opened.length} chests opened.`;
  return `Vault of ${n} chests.${find} ${lanterns ? `Lanterns: ${lanterns}. ` : ""}${picks} ${stillPossible(state, n)} still possible.${state.found !== null ? ` Returned chest ${state.found}.` : ""}`;
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
