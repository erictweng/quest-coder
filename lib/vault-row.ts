/**
 * The Spun Vault's replay scene: the vault as one row of chests, index 0 on the left. Pure replay state and layout,
 * so the component stays a thin renderer (unit-tested).
 */
import type { TimelineEvent } from "./game-types";

/** Vaults up to this size draw every chest; bigger vaults squash the chests nobody needs to see into stretches. */
export const ROW_ALL_CHESTS_MAX = 24;
/** In a big vault, the live range lo..hi is drawn chest by chest once it's this small. */
export const ROW_LIVE_FULL_MAX = 16;

export type VaultState = {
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

export type RowItem =
  | { kind: "chest"; index: number }
  /** Chests squashed into one box: `live` when some are still in lo..hi (unopened), otherwise all chalked. */
  | { kind: "stretch"; from: number; to: number; live: boolean }
  /** Between chest `after` and `after + 1`: where the numbers drop. */
  | { kind: "seam"; after: number };

/** Index of the last chest before the seam (where the numbers drop), or -1 for an unspun vault. */
export function seamAfter(values: number[]): number {
  for (let i = 0; i < values.length - 1; i += 1) if (values[i] > values[i + 1]) return i;
  return -1;
}

/** The seam is drawn only once both chests beside it are open: the viewer learns it when the code could. */
export function revealedSeam(values: number[], opened: Iterable<number>): number {
  const seam = seamAfter(values);
  if (seam < 0) return -1;
  const open = new Set(opened);
  return open.has(seam) && open.has(seam + 1) ? seam : -1;
}

const asIndex = (value: unknown, n: number) => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < n ? value : null);

/**
 * Vault state after replay event `cursor`: lanterns from the latest lo / mid / hi variables, every distinct
 * chest read so far, and the returned chest once the outcome event is reached.
 */
export function vaultStateAt(events: TimelineEvent[], cursor: number, n: number, actual?: unknown): VaultState {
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
export function stillPossible(state: Pick<VaultState, "lo" | "hi">, n: number): number {
  if (state.lo === null || state.hi === null) return n;
  return Math.max(0, state.hi - state.lo + 1);
}

/** True when chest `i` is outside lo..hi (chalked out). */
export function isChalked(state: VaultState | null, i: number): boolean {
  if (!state || state.lo === null || state.hi === null) return false;
  return i < state.lo || i > state.hi;
}

/**
 * What the row draws, left to right. Small vaults: every chest. Big vaults: the live range in full once it's small,
 * otherwise the chests around lo, mid and hi; the chests just outside the range; and every opened chest. The rest
 * squash into stretches. The seam marker appears only once revealed and both of its chests are drawn.
 */
export function rowLayout(values: number[], state: VaultState | null): RowItem[] {
  const n = values.length;
  const shown = new Set<number>();
  const add = (a: number, b: number) => { for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i += 1) shown.add(i); };
  const ranged = Boolean(state && state.lo !== null && state.hi !== null);
  if (n <= ROW_ALL_CHESTS_MAX) add(0, n - 1);
  else if (!ranged) { add(0, 2); add(n - 3, n - 1); }
  else {
    const lo = state!.lo as number, hi = state!.hi as number, mid = state!.mid;
    if (hi - lo + 1 <= ROW_LIVE_FULL_MAX) add(lo, hi);
    else { add(lo, lo + 1); add(hi - 1, hi); if (mid !== null) add(mid - 1, mid + 1); }
    add(lo - 1, lo - 1);
    add(hi + 1, hi + 1);
  }
  for (const i of state?.opened ?? []) shown.add(i);
  if (state && state.found !== null) shown.add(state.found);

  const seam = revealedSeam(values, state?.opened ?? []);
  const items: RowItem[] = [];
  const stretch = (from: number, to: number) => {
    if (to < from) return;
    const live = !ranged || (to >= (state!.lo as number) && from <= (state!.hi as number));
    items.push({ kind: "stretch", from, to, live });
  };
  let prev = -1;
  for (const i of [...shown].sort((a, b) => a - b)) {
    if (i > prev + 1) stretch(prev + 1, i - 1);
    else if (seam >= 0 && prev === seam) items.push({ kind: "seam", after: seam });
    items.push({ kind: "chest", index: i });
    prev = i;
  }
  stretch(prev + 1, n - 1);
  return items;
}

/** Plain-language summary for screen readers. */
export function describeVault(n: number, target: unknown, state: VaultState | null, limit?: number): string {
  const find = typeof target === "number" ? ` Find #${target}.` : "";
  if (!state) return `Vault of ${n} chests, all closed.${find}${limit ? ` ${limit} lockpicks.` : ""}`;
  const lanterns = [state.lo !== null ? `lo ${state.lo}` : "", state.mid !== null ? `mid ${state.mid}` : "", state.hi !== null ? `hi ${state.hi}` : ""].filter(Boolean).join(", ");
  const picks = limit ? `${state.opened.length} of ${limit} lockpicks used.` : `${state.opened.length} chests opened.`;
  return `Vault of ${n} chests.${find} ${lanterns ? `Lanterns: ${lanterns}. ` : ""}${picks} ${stillPossible(state, n)} still possible.${state.found !== null ? ` Returned chest ${state.found}.` : ""}`;
}
