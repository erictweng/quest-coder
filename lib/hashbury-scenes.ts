/**
 * Hashbury scene player: the public scene data contract (schema v1, approved Wave B scaffold), its fail-closed
 * validator, Python-spelled result badges, and the payoff / handoff rules. Pure (no React, no JSON imports), so the
 * unit tests and the content registry (content/teaching/hashbury/index.ts) share it.
 *
 * One file per question: content/teaching/hashbury/<challengeId>.json. Story → coding → worked example → payoff →
 * handoff. Drawings are data, never markup: an allowlist of SVG tags and attributes rendered as React elements
 * (components/solve/hashbury-scene.tsx). No program source, references or hidden tests ever live in this data.
 */

export const HASHBURY_SCENE_SCHEMA = "hashbury-scene.v1";
/** Forest pacing: every worked-example frame lasts 5200 ms (the approved voice pass normalised them all). */
export const HASHBURY_WORKED_MS = 5200;
/** Stage sizes in SVG user units (the drawings' coordinate systems). */
export const HASHBURY_STAGE = { w: 360, h: 300 } as const;
export const HASHBURY_PAYOFF_STAGE = { w: 360, h: 130 } as const;
/** Moving objects reach their final place at 90% of the frame, so paused or manual stills are complete. */
export const MOTION_DONE_AT = 0.9;
export const HASHBURY_PLATES = 9;

export const HASHBURY_TAGS = ["rect", "path", "text", "g", "circle", "line", "polyline", "polygon"] as const;
export const HASHBURY_ATTRS = ["x", "y", "width", "height", "fill", "stroke", "stroke-width", "d", "points", "cx", "cy", "r", "x1", "y1", "x2", "y2", "font-size", "text-anchor", "opacity", "transform"] as const;
export type HashburyTag = (typeof HASHBURY_TAGS)[number];
export type HashburyAttr = (typeof HASHBURY_ATTRS)[number];

export type HashburyValue = null | boolean | number | string | HashburyValue[] | { [key: string]: HashburyValue };
export type HashburyMotion = { from: [number, number]; to: [number, number] };
export type HashburyPrimitive = {
  tag: HashburyTag;
  attrs: Partial<Record<HashburyAttr, number | string>>;
  text?: string;
  /** Becomes `data-object` for semantic browser assertions. */
  key?: string;
  children?: HashburyPrimitive[];
  motion?: HashburyMotion;
};
export type HashburyFrame = { title: string; caption: string; ms: number; drawing: HashburyPrimitive[]; result?: HashburyValue };
export type HashburyCard = {
  flavour: string; plain: string; signature: string; steps: string[]; inputs: string[]; output: string;
  example: { input: Record<string, HashburyValue>; output: HashburyValue }; why: string;
};
export type HashburyScene = {
  id: string; lc: number; title: string; errand: string;
  card: HashburyCard;
  story: HashburyFrame[];
  worked: { input: Record<string, HashburyValue>; expected: HashburyValue; frames: HashburyFrame[] };
  payoff: { caption: string; drawing?: HashburyPrimitive[] };
  handoff: { caption: string; nextId: string };
};

const ID = /^[a-z0-9-]+$/;
const KEY = /^[A-Za-z0-9_-]+$/;
/** Values that could leave the SVG: CSS urls, script schemes, markup. Text content is set as text, never parsed. */
const UNSAFE_ATTR = /url\s*\(|javascript:|data:|<|>|&#|expression\s*\(/i;
const MAX_DEPTH = 12;
const MAX_NODES = 2000;

class SceneError extends Error {}
const fail = (where: string, why: string): never => { throw new SceneError(`${where}: ${why}`); };

function object(v: unknown, where: string, allowed: readonly string[], required: readonly string[] = allowed): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail(where, "expected an object");
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`${where}.${k}`, "unknown key");
  for (const k of required) if (!(k in o)) fail(`${where}.${k}`, "missing");
  return o;
}
function text(v: unknown, where: string, allowEmpty = false): string {
  if (typeof v !== "string" || (!allowEmpty && !v.trim())) fail(where, "expected text");
  return v as string;
}
function list(v: unknown, where: string, min = 0, max = Infinity): unknown[] {
  if (!Array.isArray(v)) fail(where, "expected a list");
  const a = v as unknown[];
  if (a.length < min || a.length > max) fail(where, `expected ${min}..${max} items, got ${a.length}`);
  return a;
}
/** A JSON value Python can print (no NaN/Infinity, no undefined). */
function value(v: unknown, where: string): void {
  if (v === null || typeof v === "boolean" || typeof v === "string") return;
  if (typeof v === "number") { if (!Number.isFinite(v)) fail(where, "number must be finite"); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => value(x, `${where}[${i}]`)); return; }
  if (typeof v === "object") { for (const [k, x] of Object.entries(v as object)) value(x, `${where}.${k}`); return; }
  fail(where, "not a JSON value");
}
function point(v: unknown, where: string): void {
  const a = list(v, where, 2, 2);
  a.forEach((n, i) => { if (typeof n !== "number" || !Number.isFinite(n)) fail(`${where}[${i}]`, "expected a number"); });
}

function primitive(v: unknown, where: string, depth: number, count: { n: number }): void {
  if (depth > MAX_DEPTH) fail(where, "drawing nested too deep");
  if (++count.n > MAX_NODES) fail(where, "drawing has too many nodes");
  const p = object(v, where, ["tag", "attrs", "text", "key", "children", "motion"], ["tag", "attrs"]);
  if (!(HASHBURY_TAGS as readonly unknown[]).includes(p.tag)) fail(`${where}.tag`, `SVG tag ${JSON.stringify(p.tag)} is not allowed`);
  const attrs = object(p.attrs, `${where}.attrs`, HASHBURY_ATTRS, []);
  for (const [k, a] of Object.entries(attrs)) {
    if (typeof a === "number") { if (!Number.isFinite(a)) fail(`${where}.attrs.${k}`, "number must be finite"); continue; }
    if (typeof a !== "string") fail(`${where}.attrs.${k}`, "expected a number or string");
    if (UNSAFE_ATTR.test(a as string)) fail(`${where}.attrs.${k}`, "unsafe attribute value");
  }
  if (p.text !== undefined) text(p.text, `${where}.text`, true);
  if (p.key !== undefined && (typeof p.key !== "string" || !KEY.test(p.key))) fail(`${where}.key`, "key must match [A-Za-z0-9_-]+");
  if (p.motion !== undefined) {
    const m = object(p.motion, `${where}.motion`, ["from", "to"]);
    point(m.from, `${where}.motion.from`); point(m.to, `${where}.motion.to`);
    // The motion writes `transform`; a base transform on the same node would be silently replaced. Nest a group.
    if ("transform" in attrs) fail(`${where}.motion`, "motion and a base transform on the same node (nest a <g>)");
  }
  if (p.children !== undefined) list(p.children, `${where}.children`).forEach((c, i) => primitive(c, `${where}.children[${i}]`, depth + 1, count));
}
function drawing(v: unknown, where: string, min = 1): void {
  const count = { n: 0 };
  list(v, where, min).forEach((p, i) => primitive(p, `${where}[${i}]`, 1, count));
}
function frame(v: unknown, where: string, worked: boolean): void {
  const f = object(v, where, ["title", "caption", "ms", "drawing", "result"], ["title", "caption", "ms", "drawing"]);
  text(f.title, `${where}.title`); text(f.caption, `${where}.caption`);
  if (!Number.isInteger(f.ms) || (f.ms as number) < 1000 || (f.ms as number) > 8000) fail(`${where}.ms`, "must be an integer 1000..8000");
  if (worked && f.ms !== HASHBURY_WORKED_MS) fail(`${where}.ms`, `worked-example frames use Forest pacing (${HASHBURY_WORKED_MS} ms)`);
  drawing(f.drawing, `${where}.drawing`);
  if ("result" in f) value(f.result, `${where}.result`);
}

/** Python equality for the JSON subset (True == 1 is NOT treated as equal here: the badge must show the exact type). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => sameValue(x, (b as unknown[])[i]));
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  return ka.length === kb.length && ka.every((k) => k in (b as object) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/**
 * Fail closed: every key is on an explicit allowlist at every level, so authoring, source or private grading fields
 * can never ride along into the browser. `expectedId` (the file name) must match the scene's `id`.
 */
export function validateHashburyScene(v: unknown, expectedId?: string): asserts v is HashburyScene {
  const s = object(v, "scene", ["id", "lc", "title", "errand", "card", "story", "worked", "payoff", "handoff"]);
  if (typeof s.id !== "string" || !ID.test(s.id)) fail("scene.id", "must match [a-z0-9-]+");
  if (expectedId !== undefined && s.id !== expectedId) fail("scene.id", `is ${JSON.stringify(s.id)}, file says ${JSON.stringify(expectedId)}`);
  const at = `scene(${s.id as string})`;
  if (!Number.isInteger(s.lc) || (s.lc as number) < 1) fail(`${at}.lc`, "must be a positive integer");
  text(s.title, `${at}.title`); text(s.errand, `${at}.errand`);
  const c = object(s.card, `${at}.card`, ["flavour", "plain", "signature", "steps", "inputs", "output", "example", "why"]);
  for (const k of ["flavour", "plain", "signature", "output", "why"]) text(c[k], `${at}.card.${k}`);
  list(c.steps, `${at}.card.steps`, 3, 4).forEach((x, i) => text(x, `${at}.card.steps[${i}]`));
  list(c.inputs, `${at}.card.inputs`, 1).forEach((x, i) => text(x, `${at}.card.inputs[${i}]`));
  const ex = object(c.example, `${at}.card.example`, ["input", "output"]);
  object(ex.input, `${at}.card.example.input`, Object.keys(ex.input ?? {}), []);
  value(ex.input, `${at}.card.example.input`); value(ex.output, `${at}.card.example.output`);
  list(s.story, `${at}.story`, 1).forEach((f, i) => frame(f, `${at}.story[${i}]`, false));
  const w = object(s.worked, `${at}.worked`, ["input", "expected", "frames"]);
  object(w.input, `${at}.worked.input`, Object.keys(w.input ?? {}), []);
  value(w.input, `${at}.worked.input`); value(w.expected, `${at}.worked.expected`);
  const frames = list(w.frames, `${at}.worked.frames`, 1);
  frames.forEach((f, i) => frame(f, `${at}.worked.frames[${i}]`, true));
  const last = frames.at(-1) as Record<string, unknown>;
  // The last worked frame states the exact answer, including False / 0 / -1 / empty results.
  if (!("result" in last)) fail(`${at}.worked.frames[last].result`, "the final worked frame must state the result");
  if (!sameValue(last.result, w.expected)) fail(`${at}.worked.frames[last].result`, `${pythonValue(last.result as HashburyValue)} differs from expected ${pythonValue(w.expected as HashburyValue)}`);
  // The worked example is the card's own public example.
  if (!sameValue(ex.input, w.input) || !sameValue(ex.output, w.expected)) fail(`${at}.worked`, "must use the same public example as the card");
  const p = object(s.payoff, `${at}.payoff`, ["caption", "drawing"], ["caption"]);
  text(p.caption, `${at}.payoff.caption`);
  if (p.drawing !== undefined) drawing(p.drawing, `${at}.payoff.drawing`, 0);
  const h = object(s.handoff, `${at}.handoff`, ["caption", "nextId"]);
  text(h.caption, `${at}.handoff.caption`);
  if (typeof h.nextId !== "string" || !ID.test(h.nextId)) fail(`${at}.handoff.nextId`, "must match [a-z0-9-]+");
  if (h.nextId === s.id) fail(`${at}.handoff.nextId`, "points at itself");
}

/** Validates a set of scenes (unique ids) and returns a lookup. */
export function sceneRegistry(raw: readonly unknown[]): ReadonlyMap<string, HashburyScene> {
  const out = new Map<string, HashburyScene>();
  for (const item of raw) {
    validateHashburyScene(item);
    if (out.has(item.id)) throw new SceneError(`scene(${item.id}): duplicate id`);
    out.set(item.id, item);
  }
  return out;
}

/**
 * Result badges in Python spelling: None, True, False, 3, [0, 1], {"k": 1}, "b". Strings keep double quotes (the
 * central fix applied to every approved mockup), so "" is visibly an empty string and never looks like nothing.
 */
export function pythonValue(v: HashburyValue | undefined): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "number") return Object.is(v, -0) ? "0" : String(v);
  if (Array.isArray(v)) return `[${v.map(pythonValue).join(", ")}]`;
  return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pythonValue(x)}`).join(", ")}}`;
}
/** The card's example line: the call's arguments as a Python dict, then the answer. */
export const exampleLine = (card: HashburyCard) => `${pythonValue(card.example.input)} → ${pythonValue(card.example.output)}`;

/** Where a moving object is at frame progress u (0..1): linear, done at 90%; reduced motion = the final place. */
export function motionAt(m: HashburyMotion, u: number, reduced: boolean): [number, number] {
  const t = reduced ? 1 : Math.max(0, Math.min(1, u / MOTION_DONE_AT));
  const r = (n: number) => Math.round(n * 100) / 100;
  return [r(m.from[0] + (m.to[0] - m.from[0]) * t), r(m.from[1] + (m.to[1] - m.from[1]) * t)];
}

// ── payoff and handoff ─────────────────────────────────────────────────────────────────────────────

export type HashburySubmit = { questId: string; passed: boolean; execution: { mode?: string }; practice?: boolean } | null | undefined;
export type HashburyKeys = { plates: number; townKey: boolean };
export type HashburyPayoff = {
  /** tick = teaching quest; boss = stamp + plate; key = the boss whose clear earned the Town Key; finale = the last errand. */
  kind: "tick" | "boss" | "key" | "finale";
  caption: string;
  handoffCaption: string;
  nextId: string;
  /** Boss clears: the brass plate number on the Cubby Wall (cleared bosses, from hashburyKeys), of 9. */
  plate?: number;
  /** This clear earned the Town Key (hashburyKeys flips to true because of it). */
  townKey: boolean;
};

/**
 * The payoff exists only for the real runner's passing, non-practice Submit of THIS quest. Run, a failed Submit, a
 * practice Submit (question still locked on the map), a stale result or the worked example never produce it.
 * Teaching quests get a tick; a boss gets a stamp and its brass plate. The Town Key is never hard-coded to an errand:
 * it shows when `keys` (hashburyKeys after the clear) has it and `keysWithout` (hashburyKeys with this boss uncleared)
 * does not, i.e. this boss is the one that earns it (errand 8, Eric 2026-10-09). `finale` = the last errand's boss
 * (the 9th plate and Ned's beat).
 */
export function hashburyPayoff(scene: HashburyScene | undefined, result: HashburySubmit, ctx: { isBoss: boolean; errand: number | null; keys: HashburyKeys; keysWithout?: HashburyKeys; finaleN?: number }): HashburyPayoff | null {
  if (!scene || !result?.passed || result.practice || result.execution.mode !== "submit" || result.questId !== scene.id) return null;
  const base = { caption: scene.payoff.caption, handoffCaption: scene.handoff.caption, nextId: scene.handoff.nextId };
  if (!ctx.isBoss) return { ...base, kind: "tick", townKey: false };
  const townKey = ctx.keys.townKey && ctx.keysWithout?.townKey === false;
  const finale = ctx.errand !== null && ctx.errand === (ctx.finaleN ?? HASHBURY_PLATES);
  return { ...base, kind: finale ? "finale" : townKey ? "key" : "boss", plate: Math.max(1, Math.min(HASHBURY_PLATES, ctx.keys.plates)), townKey };
}

/** Continue goes to `nextId` when that quest is released and open for this player; otherwise back to the hub. */
export function hashburyHandoff(nextId: string, playable: (id: string) => boolean): { to: "quest"; id: string } | { to: "hub" } {
  return playable(nextId) ? { to: "quest", id: nextId } : { to: "hub" };
}
