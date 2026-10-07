/**
 * Home, bulletin first: the world map is a pull-down shade wound up under the top bar. A strip of its torn bottom
 * edge hangs below the roll so it reads as a map; pull it (or the brass tab) down to open it over the bulletin.
 *
 * Everything is measured as `rolled`: how far the sheet is wound up (0 = open, `closedRolled()` = wound up with
 * only the strip showing). Pure functions so the gesture and the fall are unit-tested.
 */
import { ROLL_MAX, ROLL_MIN, TEAR } from "./world-map.ts";

/** Paper left hanging below the roll when the map is wound up: the torn edge plus a sliver of land. */
export const PEEK = 40;
/** Pulling down: let go past this share of the way and it drops open; less and it rolls back up. */
export const OPEN_AT = 1 / 3;
/** Pushing an open map up: let go above this share (of open) and it winds away; less and it stays open. */
export const CLOSE_AT = 2 / 3;
/** A full drop takes this long; shorter drops take less (same gravity, see `fallSeconds`). */
export const FALL_S = 0.8;
export const WIND_S = 0.45;
export const SPRING_S = 0.22;
/** Landing: the paper stretches a few px and springs back; the map and board jolt once. */
export const THUD_S = 0.2;
export const THUD_PX = 5;
export const SHAKE_PX = 2;
/** The strip you grab to roll an open map back up (the bottom of the paper). */
export const GRIP_OPEN = 18;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How far the sheet winds up when the map is closed: everything but `peek` px below the (thick) roll. */
export function closedRolled(mapH: number, peek = PEEK): number {
  return Math.max(0, mapH - ROLL_MAX - peek);
}

/**
 * Where everything sits for a given `rolled`. `progress` 0 = open … 1 = wound up; the roll thickens as it winds;
 * `camShift` moves the map's picture down so the closed strip shows the land around your character (the camera
 * centres on you; without the shift the strip would show whatever is at the bottom of the view, often fog).
 */
export function pullState(rolled: number, mapH: number, peek = PEEK) {
  const max = closedRolled(mapH, peek);
  const progress = max ? clamp(rolled / max, 0, 1) : 1;
  const rollH = Math.round(ROLL_MIN + progress * (ROLL_MAX - ROLL_MIN));
  const camShift = Math.round(progress * (mapH / 2 - peek / 2 - TEAR / 2));
  return { progress, rollH, wind: 9 - progress * 5, camShift };
}

/** Let go after a drag: open or wound up? `wasOpen` = the map was open when the drag started. */
export function settleTo(rolled: number, mapH: number, wasOpen: boolean, peek = PEEK): "open" | "closed" {
  const opened = 1 - pullState(rolled, mapH, peek).progress;
  return wasOpen ? (opened < CLOSE_AT ? "closed" : "open") : (opened > OPEN_AT ? "open" : "closed");
}

/** The fall: distance covered grows with time² (it starts slow and lands fast). `u` is 0…1 of the fall's time. */
export const fallAt = (u: number) => clamp(u, 0, 1) ** 2;
/** Same gravity from any height: a fall of a quarter of the way takes half as long as the whole way. */
export function fallSeconds(distance: number, full: number): number {
  return full > 0 ? Math.max(0.12, FALL_S * Math.sqrt(clamp(distance / full, 0, 1))) : 0;
}
/** Winding up / springing back: fast, then easing into place. */
export const easeOut = (u: number) => 1 - (1 - clamp(u, 0, 1)) ** 3;
/** The landing thud at `u` (0…1 of THUD_S): how far past open the paper stretches (negative rolled), and the jolt. */
export function thudAt(u: number) {
  const k = clamp(u, 0, 1);
  return { rolled: -Math.round(THUD_PX * Math.sin(Math.PI * k)), shake: k < 0.5 ? (Math.floor(k * 12) % 2 ? SHAKE_PX : -SHAKE_PX) : 0 };
}

/**
 * The bulletin is the page now: it starts just under the hanging strip (tucked under its torn edge) and scrolls
 * up under the roll. `boardTop` is measured from the top of the layers (navH - 4); `scrollHeight` is the page length.
 */
export function boardLayout({ viewportH, navH, tabBar, bulletinH, gap, peek = PEEK }: { viewportH: number; navH: number; tabBar: number; bulletinH: number; gap: number; peek?: number }) {
  const boardTop = ROLL_MAX + peek - TEAR;
  const room = viewportH - (navH - 4) - boardTop - gap - tabBar;
  return { boardTop, scrollHeight: viewportH + Math.max(0, bulletinH - room) };
}

/** Loading screen: show the courier at least this long (no flicker) and at most this long (then go on anyway). */
export const LOADER_MIN_MS = 600;
export const LOADER_MAX_MS = 4_000;
/** The courier dashes off, then the screen fades. */
export const LOADER_LEAVE_MS = 450;
export function loaderDone(elapsedMs: number, loaded: boolean): boolean {
  return elapsedMs >= LOADER_MAX_MS || (loaded && elapsedMs >= LOADER_MIN_MS);
}
