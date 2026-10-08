/**
 * Forest of Patience LeetCode ladder (Pip 509 → Ulla 1137 → Mallow 746): the public teaching visuals and the pixel
 * art drawn from them. Pure: every function returns a list of shapes for one picture at progress `u` (0..1), so
 * frames are deterministic and unit-testable; components/solve/forest-teaching-scene.tsx renders the shapes as SVG.
 * Ported from the approved mockup (mock.js); only Pip's oak changed after review: every squirrel pair now sits in its
 * own nest, so the picture's answer (nests) is countable at a glance.
 *
 * No program source lives here. Worked-example frames carry only allowlisted values from a real Python trace
 * (scripts/build_forest_teaching.py): call trees (argument, return value, repeat/ledger flags), chalk marks and costs.
 */
import { clamp01, easeIn, easeOut } from "./story-beats.ts";

export type ForestActor = "pip" | "ulla" | "mallow";
export type ForestTreeNode = { id: number; parent: number | null; depth: number; arg: number; value: number; kids: number[]; repeat?: boolean; hit?: boolean };
export type ForestTreeOp = { op: "call" | "return"; id: number; value?: number };
export type ForestVisual =
  | { kind: "forest-intro"; actor: ForestActor; action: string }
  | {
    kind: "forest-tree"; unit: "month" | "night"; mode: "plain" | "forgetful" | "ledger";
    nodes: ForestTreeNode[]; order: ForestTreeOp[]; upto: number; prevUpto: number;
    slots: string[]; code: string; ledger?: Record<string, number>;
  }
  | { kind: "forest-stairs"; cost: number[]; chalk: (number | null)[]; i?: number; one?: number; two?: number; route?: number[]; slots: string[]; code: string };

export type Shape =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: string; o?: number }
  | { t: "text"; x: number; y: number; s: string; size: number; fill: string; anchor: "start" | "middle" | "end"; weight: number }
  | { t: "path"; d: string; stroke: string; width: number; dash?: string; o?: number }
  | { t: "g"; x: number; y: number; scale: number; rotate?: { deg: number; cx: number; cy: number }; o?: number; kids: Shape[] };

/** The intro beats per actor, in order (story JSON references these names). */
export const FOREST_INTRO_ACTIONS: Record<ForestActor, readonly string[]> = {
  pip: ["wren", "approach", "chatter", "protect", "twigs", "month01", "babies", "stay", "why", "ask"],
  ulla: ["swoop", "bonk", "proud", "dark", "night1", "friends", "add", "forget", "ledger", "ask"],
  mallow: ["arrive", "catch", "steps", "start", "push", "landing", "cheap", "nearmiss", "chalk", "ask"],
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const R = (x: number, y: number, w: number, h: number, fill: string, o?: number): Shape => ({ t: "rect", x: r2(x), y: r2(y), w: r2(w), h: r2(h), fill, ...(o === undefined ? {} : { o: r2(o) }) });
const T = (x: number, y: number, s: string, size = 5.5, fill = "#FFF3C4", anchor: "start" | "middle" | "end" = "middle", weight = 400): Shape => ({ t: "text", x: r2(x), y: r2(y), s, size, fill, anchor, weight });
const P = (d: string, stroke: string, width: number, dash?: string): Extract<Shape, { t: "path" }> => ({ t: "path", d, stroke, width, ...(dash ? { dash } : {}) });

function spr(grid: readonly string[], pal: Record<string, string>, x: number, y: number, scale = 1, o?: number): Shape {
  const kids: Shape[] = [];
  grid.forEach((row, j) => {
    let i = 0;
    while (i < row.length) {
      const c = row[i];
      let e = i + 1;
      while (e < row.length && row[e] === c) e++;
      if (pal[c]) kids.push({ t: "rect", x: i, y: j, w: e - i, h: 1, fill: pal[c] });
      i = e;
    }
  });
  return { t: "g", x: r2(x), y: r2(y), scale, kids, ...(o === undefined ? {} : { o }) };
}

const KNIGHT = [".....gg.....", "....gGg.....", "...iiiiii...", "..iIIhhIIi..", ".iIIhIIIIIi.", ".iIkkkkkkIi.", ".iIIIIIIIIi.", ".iIIkIIkIIi.", ".iIIIIIIIIi.", "..iIIIIIIi..", "...iiiiii...", "..rrRRRRrr.."];
const KPAL = { i: "#0F0E13", I: "#B9BEC9", h: "#E3E6EC", k: "#111014", g: "#9A6B12", G: "#F2C14E", r: "#7A1E25", R: "#B8323C" };
const FPAL = { t: "#986038", e: "#FFF3C4", s: "#C28B51", f: "#8C7A66", w: "#F3E9D2", E: "#F2C14E", b: "#F5A05A", d: "#6A5A4A", m: "#796673", x: "#302434", p: "#E8C2A8", n: "#E39A8A", y: "#FFE7A3", Y: "#C9A24E" };
const SQUIRREL = [".....ttt..", "....tttt..", ".ee.tttt..", ".sssttt...", "ssssst....", ".ssss.....", ".ssss.....", ".ss.ss...."];
const OWL = ["..f....f..", ".ffffffff.", "fwEffffEwf", "ffffbbffff", ".ffffffff.", ".ffddddff.", "..ffddff..", "..ffffff..", "...ff.ff.."];
const MOLE = ["..mmmmm...", ".mmmmmmm..", "mmxmmxmmp.", "mmmmmmmmpp", "mmmnnnmmp.", ".mmmmmmm..", "..mm.mm..."];
const MOTH = ["y.y", "yYy", ".Y."];

const knight = (x: number, y: number, s = 1): Shape[] => [spr(KNIGHT, KPAL, x, y, s), R(x + 13 * s, y + 6 * s, 3 * s, 3 * s, "#8BE29E")];
const squirrel = (x: number, y: number, s = 1.5, o?: number) => spr(SQUIRREL, FPAL, x, y, s, o);
const owl = (x: number, y: number, s = 1.5) => spr(OWL, FPAL, x, y, s);
const mole = (x: number, y: number, s = 2) => spr(MOLE, FPAL, x, y, s);
const moth = (x: number, y: number, s = 1.4): Shape[] => [R(x - 1, y - 1, 3 * s + 2, 3 * s + 2, "#FFE7A3", 0.18), spr(MOTH, FPAL, x, y, s)];
const pip = (x: number, y: number): Shape[] => [squirrel(x, y, 1.5), R(x + 1.5, y + 1.5, 7, 2, "#F3E9D2"), R(x, y + 9, 9, 2, "#8BE29E")];

function forest(): Shape[] {
  const s: Shape[] = [R(0, 0, 160, 100, "#120E0A")];
  for (let i = 0; i < 9; i++) s.push(R(i * 19, 12, 14, 18 + (i % 3) * 5, "#262B27"), R(i * 19 + 5, 31, 4, 55, "#2B1F14"));
  s.push(R(0, 86, 160, 14, "#382719"));
  return s;
}
const sign = (x: number, y: number, w: number, lines: string[], fill = "#F3E9D2"): Shape[] => [
  R(x - 1, y - 1, w + 2, lines.length * 7 + 4, "#2A1C10"), R(x, y, w, lines.length * 7 + 2, fill),
  ...lines.map((l, i) => T(x + w / 2, y + 6.5 + i * 7, l, 5, "#2A1C10")),
];

/* ---------------- Pip: the oak, one nest per pair ---------------- */
/** Month each pair moved in, for every pair (= nest) in the oak in month m. Simulates the story rule, not the formula. */
export function nestsAt(m: number): number[] {
  const nests: number[] = [];
  for (let k = 1; k <= m; k++) {
    if (k === 1) { nests.push(1); continue; }
    const grown = nests.filter((b) => b <= k - 2).length;
    for (let j = 0; j < grown; j++) nests.push(k);
  }
  return nests;
}
/** Where nest k sits in the oak (two per branch, four branches). */
export const NEST_SLOTS = [[86, 26], [122, 26], [86, 42], [122, 42], [86, 58], [122, 58], [86, 74], [122, 74]] as const;
function nest(x: number, y: number, opts: { fresh: boolean; old: boolean; founders: boolean }): Shape[] {
  const s: Shape[] = [];
  if (opts.old) s.push(R(x - 3, y - 4, 32, 15, "#F2C14E", 0.22));
  if (opts.fresh) s.push(R(x - 3, y - 4, 32, 15, "#8BE29E", 0.28));
  // Two squirrels sit IN the nest: heads above the rim, the twig bowl drawn over their bodies.
  const sc = opts.fresh ? 0.65 : 0.8;
  s.push(squirrel(x + 3, y - 2 + (opts.fresh ? 1 : 0), sc), squirrel(x + 13, y - 2 + (opts.fresh ? 1 : 0), sc));
  s.push(R(x, y + 3, 26, 2, "#986038"), R(x + 1, y + 5, 24, 4, "#6A4A2C"), R(x + 3, y + 9, 20, 1.5, "#5C4028"));
  for (let k = 0; k < 5; k++) s.push(R(x + 2 + k * 5, y + 4 + (k % 2), 3, 1, "#B07A48"));
  if (opts.founders) s.push(R(x + 4, y - 1.5, 4, 1.5, "#F3E9D2"));
  if (opts.fresh) s.push(T(x + 13, y - 4.5, "new", 4.2, "#8BE29E"));
  return s;
}
function oak(m: number, opts: { highlightOld?: boolean } = {}): Shape[] {
  const s: Shape[] = [R(80, 4, 80, 16, "#2F4A2A"), R(86, 0, 66, 6, "#294025"), R(112, 18, 6, 68, "#5C4028"), R(113, 18, 2, 68, "#7A5637", 0.7)];
  for (const [, y] of NEST_SLOTS.filter((_, k) => k % 2 === 0)) s.push(R(82, y + 10, 76, 2, "#7A5637"));
  nestsAt(m).forEach((born, k) => {
    const [x, y] = NEST_SLOTS[k];
    s.push(...nest(x, y, { fresh: born === m && m > 1, old: Boolean(opts.highlightOld) && born <= m - 1, founders: born === 1 }));
  });
  return s;
}
const nestWord = (n: number) => `${n} nest${n === 1 ? "" : "s"}`;
function pipScene(a: string, u: number, nests: readonly number[]): Shape[] {
  const s = forest();
  const v = easeOut(u);
  if (a === "wren") {
    s.push(...knight(20, 72, 1.2));
    s.push({ t: "g", x: 90, y: 56, scale: 1, kids: [R(-4, 0, 20, 4, "#8BE29E"), R(0, 4, 12, 9, "#E8C2A8"), R(-1, 13, 14, 15, "#1E6B3A"), R(-8, 15, 9, 3, "#E8C2A8")] });
    s.push(R(81 - v * 44, 70 - Math.sin(v * Math.PI) * 8, 4, 4, "#8BE29E"));
    s.push(T(80, 23, "Wren's last Heartwood Seed"), T(80, 34, "Destination: the shrine"));
  } else if (a === "approach") {
    s.push(...oak(1), ...knight(4 + v * 40, 72, 1.2), squirrel(98, 14 - Math.sin(u * 9) * 2, 1), squirrel(140, 50, 1));
    s.push(T(52, 20, "Pip's oak →"));
  } else if (a === "chatter" || a === "protect" || a === "twigs") {
    s.push(...oak(1), ...knight(16, 72, 1.2), R(36, 80, 74, 6, "#7A5637"));
    ([[72, "Mine!"], [86, "No, MINE!"], [100, ""]] as const).forEach(([x, say], k) => {
      const y = 68 + (a === "chatter" ? Math.sin(u * 22 + k * 2) * 2 : 0);
      s.push(squirrel(x, y, k === 2 ? 1 : 1.2));
      if (k === 2 && a === "chatter") s.push(R(x - 1, y + 1, 2, 4, "#E8C2A8"), R(x + 6, y + 1, 2, 4, "#E8C2A8"));
      if (a === "chatter" && say) s.push(T(x + 4, 52 + (k % 2) * 8, say, 5));
    });
    const px = a === "protect" ? 60 - v * 6 : a === "twigs" ? 54 : 60;
    s.push(...pip(px, 64));
    if (a === "protect") s.push(R(px + 12, 70, 4 + v * 10, 2, "#E8C2A8"), T(px + 4, 54, "One voice!", 5));
    if (a === "twigs") { const tx = 30 + v * 20; s.push(R(tx, 77, 22, 2, "#986038"), R(tx + 4, 75, 2, 2, "#986038"), R(tx + 14, 79, 2, 2, "#986038"), T(52, 40, "How many nests?", 6)); }
  } else if (a === "month01") {
    const m = u < 0.45 ? 0 : 1;
    s.push(...oak(m), ...sign(6, 30, 62, ["month 0: 0 nests", m === 1 ? "month 1: 1 nest" : "month 1: ?"]));
    s.push(m === 1 ? T(100, 98, "Pip + her mate build a nest", 5) : T(118, 98, "empty oak", 5));
  } else if (a === "babies") {
    const m = Math.min(3, 1 + Math.floor(u * 3));
    s.push(...oak(m), ...sign(10, 30, 50, [`month ${m}`, nestWord(nestsAt(m).length)]));
    s.push(T(42, 98, m === 1 ? "just moved in" : m === 2 ? "growing up..." : "first baby pair: new nest!", 5.5, m === 3 ? "#8BE29E" : "#FFF3C4"));
  } else if (a === "stay") {
    const m = Math.min(6, Math.floor(u * 7));
    s.push(...oak(m), ...sign(10, 30, 50, [`month ${m}`, nestWord(nests[m])]));
    nests.forEach((n, i) => { if (i <= m) s.push(T(10 + i * 10, 96, String(n), 6, i === m ? "#F2C14E" : "#FFF3C4")); });
    s.push(T(42, 84, "months 0 to 6", 4.5, "#CFC4AC"));
  } else if (a === "why") {
    s.push(...oak(4, { highlightOld: true }), ...sign(6, 26, 62, ["month 4", "2 + 1 = 3 nests"]));
    s.push(R(8, 52, 6, 4, "#F2C14E", 0.5), T(16, 56, "from month 3: 2", 4.6, "#FFF3C4", "start"));
    s.push(R(8, 61, 6, 4, "#8BE29E", 0.6), T(16, 65, "new nests: 1", 4.6, "#FFF3C4", "start"));
  } else if (a === "ask") {
    s.push(...oak(3), ...knight(16, 72, 1.2), ...pip(48, 64));
    s.push(...sign(14, 30, 68, ["month n", "→ how many nests?"], "#FFF3C4"));
  }
  return s;
}

/* ---------------- Ulla: lantern moths and the ledger ---------------- */
function ullaScene(a: string, u: number, moths: readonly number[]): Shape[] {
  const s = forest();
  const v = easeOut(u);
  const branch = R(106, 29, 50, 5, "#7A5637"), stump = R(96, 75, 25, 11, "#7A5637");
  if (a === "swoop" || a === "bonk") {
    s.push(branch, stump, ...knight(16, 72, 1.2));
    let x: number, y: number, rot = 0;
    if (a === "swoop") { x = 145 - v * 60; y = 6 + v * 24; }
    else { x = 85 + Math.min(u / 0.45, 1) * 20; y = 30 + easeIn(clamp01((u - 0.45) / 0.55)) * 31; rot = u < 0.45 ? -18 * u / 0.45 : 12 * (1 - u); }
    const wing = Math.sin(u * Math.PI * 8) * 4;
    const kids: Shape[] = [R(-4, 4 + wing, 7, 3, "#8C7A66"), R(13, 4 - wing, 7, 3, "#8C7A66"), owl(0, 0)];
    if (a === "swoop" || u < 0.45) kids.push(R(2, 3, 11, 1.5, "#FFF3C4"));
    s.push({ t: "g", x: r2(x), y: r2(y), scale: 1, rotate: { deg: r2(rot), cx: 7, cy: 7 }, kids });
    if (a === "bonk" && u > 0.4) {
      const f = easeIn(clamp01((u - 0.45) / 0.55));
      s.push(R(106 + f * 8, 36 + f * 46, 7, 2, "#FFF3C4"));
      if (u < 0.7) s.push(T(118, 26, "BONK", 5, "#F2C14E"));
    }
  } else if (a === "proud") {
    s.push(branch, stump, ...knight(16, 72, 1.2), owl(100, 61), R(118, 84, 7, 2, "#FFF3C4"), T(110, 52, "Meant to do that.", 5));
  } else if (a === "dark" || a === "night1") {
    s.push(stump, owl(100, 61), ...knight(16, 72, 1.2));
    const lit = a === "night1" ? 1 : v;
    s.push(R(0, 0, 160, 100, "#000000", 0.6 - 0.25 * lit));
    s.push(R(66, 60, 3, 16, "#5C4028"), R(62, 56, 10, 6, "#7A5637"), R(63, 62, 8, 9, "#F2C14E", 0.4 + 0.6 * lit), R(56, 52, 22, 24, "#F2C14E", 0.12 * lit));
    if (a === "night1") {
      const n = u < 0.4 ? 0 : 1;
      s.push(...sign(8, 10, 56, [`night ${n}`, n === 1 ? "1 moth arrives" : "0 moths arrive"]));
      if (n === 1) { const k = clamp01((u - 0.4) / 0.5); s.push(...moth(140 - k * 70, 20 + k * 30)); }
    } else s.push(T(80, 30, "to Mallow →", 6, "#CFC4AC"));
  } else if (a === "friends") {
    s.push(R(0, 0, 160, 100, "#000000", 0.35));
    const X = [22, 56, 90, 124];
    X.forEach((x, i) => s.push(R(x - 14, 40, 28, 30, "#1C1A24"), T(x, 80, `night ${i + 1}`, 5)));
    s.push(...moth(X[0] - 3, 50), T(X[0], 36, "arrives", 4.6, "#F2C14E"));
    for (let k = 1; k <= 3; k++) {
      if (u * 4 >= k) s.push(R(X[k - 1] + 6, 54, X[k] - X[k - 1] - 12, 1.5, "#FFE7A3", 0.7), ...moth(X[k] - 3, 50), T(X[k], 36, "+1 friend", 4.6, "#8BE29E"));
    }
    if (u > 0.85) s.push(T(150, 56, "then", 4.6, "#CFC4AC"), T(150, 63, "stops", 4.6, "#CFC4AC"));
    s.push(T(80, 94, "one moth's friends", 5, "#CFC4AC"));
  } else if (a === "add") {
    s.push(R(0, 0, 160, 100, "#000000", 0.35));
    moths.slice(0, 5).forEach((n, i) => {
      const x = 16 + i * 30, hgt = n * 9, show = i < 4 || u > 0.6;
      s.push(T(x + 8, 92, `night ${i}`, 4.6));
      if (show) {
        s.push(R(x, 80 - hgt, 16, hgt, i === 4 ? "#F2C14E" : "#8C7A66"));
        for (let k = 0; k < n; k++) s.push(...moth(x + 5, 80 - hgt + k * 9 + 2, 1.2));
        s.push(T(x + 8, 76 - hgt, String(n), 6, i === 4 ? "#F2C14E" : "#FFF3C4"));
      }
    });
    if (u > 0.2) s.push(R(46, 22, 90, 1.5, "#FFE7A3", 0.6), R(46, 22, 1.5, 6, "#FFE7A3", 0.6), R(134.5, 22, 1.5, 6, "#FFE7A3", 0.6));
    s.push(T(90, 16, `${moths[3]} + ${moths[2]} + ${moths[1]} = ${moths[4]}`, 6.5, "#F2C14E"));
  } else if (a === "forget" || a === "ledger" || a === "ask") {
    s.push(stump, owl(100, 61), ...knight(16, 72, 1.2), R(118, 84, 7, 2, "#FFF3C4"));
    if (a === "forget") {
      const k = Math.min(3, Math.floor(u * 4) + 1);
      for (let i = 0; i < k; i++) s.push(...sign(40 + i * 34, 14 + (i % 2) * 8, 30, ["night 3?"], "#DFF0FF"));
      s.push(T(80, 52, `counted ${k} time${k > 1 ? "s" : ""}`, 5.5, "#E8573F"));
    } else if (a === "ledger") {
      s.push(R(40, 14, 70, 44, "#2A1C10"), R(41, 15, 68, 42, "#F3E9D2"), R(74, 15, 1, 42, "#A8865A"), T(57, 23, "LEDGER", 5, "#7A2430"));
      [1, 2, 3, 4].forEach((night, i) => { if (u * 5 > i + 0.5) s.push(T(44, 32 + i * 7, `night ${night}: ${moths[night]}`, 4.8, "#2A1C10", "start")); });
      s.push(T(92, 32, "1. look up", 4.4, "#2A1C10"), T(92, 40, "2. count if", 4.4, "#2A1C10"), T(92, 46, "missing", 4.4, "#2A1C10"), T(92, 54, "3. write", 4.4, "#2A1C10"));
    } else {
      s.push(...sign(34, 18, 70, ["night n", "→ how many moths arrive?"], "#FFF3C4"));
    }
  }
  return s;
}

/* ---------------- Mallow: thorn steps ---------------- */
const SX = [40, 64, 88], STOP = (i: number) => 78 - i * 12, LAND = { x: 112, top: 42, w: 40 };
function rootSteps(cost: readonly number[], opts: { glow?: number[]; landGlow?: boolean } = {}): Shape[] {
  const s: Shape[] = [R(0, 0, 160, 10, "#2B1F14"), R(0, 8, 160, 3, "#5C4028")];
  for (let k = 0; k < 8; k++) s.push(R(6 + k * 21, 10, 3, 8 + (k % 3) * 4, "#5C4028"));
  cost.forEach((c, i) => {
    const x = SX[i], top = STOP(i);
    s.push(R(x, top, 24, 86 - top, "#5C4028"), R(x, top, 24, 3, opts.glow?.includes(i) ? "#8BE29E" : "#7A5637"));
    for (let k = 0; k < Math.min(c, 5); k++) s.push(R(x + 2 + k * 4.5, top - 2, 2, 2, "#B8323C"), R(x + 2.5 + k * 4.5, top - 3, 1, 1, "#E8573F"));
    s.push(T(x + 12, top + 9, `${c} pricks`, 4.4, "#FFF3C4"), T(x + 12, top + 15, `step ${i}`, 4.2, "#CFC4AC"));
  });
  s.push(R(LAND.x, LAND.top, LAND.w, 86 - LAND.top, "#4A3424"), R(LAND.x, LAND.top, LAND.w, 3, opts.landGlow ? "#F2C14E" : "#8A8F9C"), T(LAND.x + 20, LAND.top + 10, "landing", 5, opts.landGlow ? "#F2C14E" : "#FFF3C4"));
  return s;
}
const standAt = (i: number) => (i === 3 ? { x: LAND.x + 14, y: LAND.top - 12 } : { x: SX[i] + 6, y: STOP(i) - 12 });
function arc(a: number, b: number, color: string): Shape {
  const p = standAt(a), q = standAt(b), x1 = p.x + 6, y1 = p.y + 4, x2 = q.x + 6, y2 = q.y + 4;
  return P(`M${x1} ${y1} Q${(x1 + x2) / 2} ${Math.min(y1, y2) - 16} ${x2} ${y2}`, color, 1.6);
}
function mallowScene(a: string, u: number, cost: readonly number[]): Shape[] {
  const s: Shape[] = [R(0, 0, 160, 100, "#120E0A"), R(0, 86, 160, 14, "#382719")];
  const v = easeOut(u);
  if (a === "arrive") {
    s.push(R(0, 0, 160, 12, "#2B1F14"), mole(122, 72), ...knight(8 + v * 50, 74, 1));
    for (let k = 0; k < 3; k++) s.push(...moth(20 + v * 90 + k * 10, 30 + Math.sin(u * 10 + k) * 5));
    s.push(T(132, 66, "Mallow", 5, "#CFC4AC"));
  } else if (a === "catch") {
    s.push(R(0, 0, 160, 12, "#2B1F14"), mole(122, 72), ...knight(48, 74, 1));
    const f = easeIn(clamp01(u / 0.7));
    s.push(R(129, 12 + f * 56, 4, 4, "#8A8F9C"), R(127 - (u > 0.7 ? 4 : 0), 70, 10, 2, "#E8C2A8"));
    if (u > 0.72) s.push(T(130, 60, "caught.", 5, "#F2C14E"));
  } else {
    s.push(...rootSteps(cost, { glow: a === "start" ? [0, 1] : [], landGlow: a === "landing" || a === "ask" }), mole(6, 72));
    if (a === "steps") s.push(T(48, 30, "thorns on every step", 5, "#E8573F"));
    if (a === "start") s.push(T(52, 56, "start here", 5, "#8BE29E"), ...knight(SX[0] + 6, STOP(0) - 12));
    if (a === "push") {
      const k = clamp01(u * 1.3), p = standAt(0), q = standAt(1);
      s.push(...knight(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k - Math.sin(k * Math.PI) * 8));
      if (u > 0.2) s.push(T(SX[0] + 12, STOP(0) - 18, `-${cost[0]} pricks`, 5, "#E8573F"));
      s.push(T(116, 24, "up 1 or 2", 5, "#CFC4AC"));
    }
    if (a === "landing") s.push(...knight(LAND.x + 14, LAND.top - 12), T(132, 30, "finish", 5, "#F2C14E"));
    if (a === "cheap" || a === "nearmiss") {
      const route = a === "cheap" ? [0, 2, 3] : [1, 3];
      const seg = Math.min(route.length - 2, Math.floor(u * (route.length - 1))), k = clamp01(u * (route.length - 1) - seg);
      for (let i = 0; i < route.length - 1; i++) if (i < seg || (i === seg && k > 0)) s.push(arc(route[i], route[i + 1], a === "cheap" ? "#8BE29E" : "#F5A05A"));
      const p = standAt(route[seg]), q = standAt(route[seg + 1]);
      s.push(...knight(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k - Math.sin(k * Math.PI) * 6));
      s.push(T(64, 24, a === "cheap" ? `${cost[0]} + ${cost[2]} = ${cost[0] + cost[2]} pricks` : `${cost[1]} pricks`, 6.5, a === "cheap" ? "#8BE29E" : "#F5A05A"));
    }
    if (a === "chalk") s.push(...knight(26, 74, 1), R(18 + v * 10, 76 - Math.sin(v * Math.PI) * 6, 5, 2, "#F3E9D2"), T(52, 30, "Mallow's chalk", 5, "#F3E9D2"));
    if (a === "ask") s.push(...sign(14, 16, 70, ["fewest pricks", "→ a number"], "#FFF3C4"));
  }
  return s;
}

/** Story constants the intro pictures print; checked against the story rule (nestsAt) and the trace in unit tests. */
export const FOREST_STORY_NUMBERS = { nests: [0, 1, 1, 2, 3, 5, 8], moths: [0, 1, 1, 2, 4, 7, 13], cost: [4, 9, 2] } as const;

/** One intro picture (160 × 100 viewBox) at beat progress u. */
export function forestIntroShapes(actor: ForestActor, action: string, u: number): Shape[] {
  const k = clamp01(u);
  if (actor === "pip") return pipScene(action, k, FOREST_STORY_NUMBERS.nests);
  if (actor === "ulla") return ullaScene(action, k, FOREST_STORY_NUMBERS.moths);
  return mallowScene(action, k, FOREST_STORY_NUMBERS.cost);
}

/* ---------------- worked examples (360 × 220 viewBox) ---------------- */
type TreeVisual = Extract<ForestVisual, { kind: "forest-tree" }>;
type StairsVisual = Extract<ForestVisual, { kind: "forest-stairs" }>;
export const TREE_BOX = { w: 56, h: 41 } as const;

/** Leaf-order layout of a call tree: x centre and y top for every node id. */
export function treeLayout(nodes: readonly ForestTreeNode[]) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const root = nodes.find((n) => n.parent === null);
  const pos = new Map<number, number>();
  let leaf = 0, maxD = 0;
  const walk = (id: number) => {
    const n = by.get(id)!;
    maxD = Math.max(maxD, n.depth);
    if (!n.kids.length) pos.set(id, leaf++);
    else { n.kids.forEach(walk); pos.set(id, (pos.get(n.kids[0])! + pos.get(n.kids[n.kids.length - 1])!) / 2); }
  };
  if (root) walk(root.id);
  const gap = 340 / Math.max(1, leaf), bw = Math.min(TREE_BOX.w, gap - 6), bh = TREE_BOX.h;
  const yStep = Math.min(52, (196 - 12 - bh) / Math.max(1, maxD));
  return { by, bw, bh, x: (id: number) => 10 + (pos.get(id)! + 0.5) * gap, y: (id: number) => 12 + by.get(id)!.depth * yStep };
}

export function treeShapes(v: TreeVisual, u: number, reduced: boolean): Shape[] {
  const { by, bw, bh, x: X, y: Y } = treeLayout(v.nodes);
  const called = new Map<number, number>(), ret = new Map<number, { v: number; i: number }>();
  v.order.slice(0, v.upto).forEach((o, i) => { if (o.op === "call") called.set(o.id, i); else ret.set(o.id, { v: o.value ?? 0, i }); });
  const show = (i: number) => (i < v.prevUpto || reduced ? 1 : clamp01(u * 2.5));
  const valShown = (i: number) => i < v.prevUpto || reduced || u >= 0.55;
  const last = v.order[v.upto - 1];
  const repeat = v.mode === "forgetful", hit = v.mode === "ledger";
  const s: Shape[] = [R(0, 0, 360, 220, "#0B0A10"), R(0, 206, 360, 14, "#382719")];
  for (let i = 0; i < 8; i++) s.push(R(i * 48, 0, 34, 6 + (i % 3) * 3, "#1A1D1B"));
  for (const [id] of called) {
    const n = by.get(id)!;
    if (n.parent === null || !called.has(n.parent)) continue;
    s.push({ ...P(`M${r2(X(n.parent))} ${r2(Y(n.parent) + bh)} L${r2(X(id))} ${r2(Y(id))}`, "#7A5637", 2), o: r2(show(called.get(id)!)) });
  }
  for (const [id, ci] of called) {
    const n = by.get(id)!, x = X(id) - bw / 2, y = Y(id), r = ret.get(id), active = last?.id === id;
    const known = Boolean(r && valShown(r.i));
    const g: Shape[] = [];
    if (repeat && n.repeat) g.push(R(x - 3, y - 3, bw + 6, bh + 6, "#B8323C", 0.5));
    if (active) g.push(R(x - 3, y - 3, bw + 6, bh + 6, "#F2C14E", 0.55));
    const edge = hit && n.hit ? "#2F8F4E" : repeat && n.repeat ? "#B8323C" : known ? "#1E6B3A" : "#8A5E37";
    g.push(R(x - 1.5, y - 1.5, bw + 3, bh + 3, edge), R(x, y, bw, bh, n.hit && hit ? "#E2F2DA" : "#F3E9D2"));
    g.push(T(x + bw / 2, y + 8.5, v.unit, 7.5, "#5B4632"), T(x + bw / 2, y + 25, String(n.arg), 13, "#2A1C10", "middle", 700));
    g.push(T(x + bw / 2, y + 37, known && r ? `= ${r.v}` : "?", 10, known ? "#1E6B3A" : "#7A2430", "middle", 700));
    if (hit && n.hit && known) g.push(T(x + bw / 2, y + bh + 9, "ledger", 8, "#8BE29E"));
    s.push({ t: "g", x: 0, y: 0, scale: 1, o: r2(show(ci)), kids: g });
  }
  if (repeat) s.push(R(8, 209, 7, 7, "#B8323C"), T(19, 215.5, "counted again", 8, "#FFF3C4", "start"));
  else if (hit) s.push(R(8, 209, 7, 7, "#2F8F4E"), T(19, 215.5, "answered from the ledger", 8, "#FFF3C4", "start"));
  else s.push(T(8, 215.5, `each box: ${v.unit}, then its nests`, 8, "#CFC4AC", "start"));
  if (!reduced && u < 0.55) {
    // The answer climbing to the box that asked for it.
    const fresh = v.order.slice(v.prevUpto, v.upto).filter((o) => o.op === "return" && by.get(o.id)!.parent !== null && called.has(by.get(o.id)!.parent!));
    const o = fresh[fresh.length - 1];
    if (o) {
      const k = easeOut(clamp01(u / 0.55)), parent = by.get(o.id)!.parent!;
      const x1 = X(o.id), y1 = Y(o.id), x2 = X(parent), y2 = Y(parent) + bh - 6;
      s.push(R(x1 + (x2 - x1) * k - 7, y1 + (y2 - y1) * k - 6, 14, 12, "#F2C14E"), T(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k + 3, String(o.value), 9, "#2A1C10", "middle", 700));
    }
  }
  if (v.mode !== "plain") s.push(T(352, 216, repeat ? "FORGETFUL ULLA" : "WITH THE LEDGER", 9, repeat ? "#E8573F" : "#8BE29E", "end", 700));
  return s;
}

const ESX = [40, 116, 192], ETOP = (i: number) => 170 - i * 34, ELAND = { x: 268, top: 66, w: 88 };
const eStand = (i: number, n: number) => (i === n ? { x: ELAND.x + 16, y: ELAND.top - 22 } : { x: ESX[i] + 14, y: ETOP(i) - 22 });
export function stairsShapes(f: StairsVisual, u: number, reduced: boolean): Shape[] {
  const cost = f.cost, n = cost.length;
  const s: Shape[] = [R(0, 0, 360, 220, "#0B0A10"), R(0, 206, 360, 14, "#382719"), R(0, 0, 360, 8, "#2B1F14")];
  for (let k = 0; k < 12; k++) s.push(R(10 + k * 30, 8, 4, 6 + (k % 3) * 5, "#5C4028"));
  const reveal = reduced || u >= 0.6;
  cost.forEach((c, i) => {
    const x = ESX[i], top = ETOP(i);
    s.push(R(x, top, 76, 206 - top, "#5C4028"), R(x, top, 76, 4, "#7A5637"), R(x + 4, top + 4, 3, 206 - top - 4, "#7A5637", 0.5));
    for (let k = 0; k < Math.min(c, 6); k++) s.push(R(x + 6 + k * 11, top - 4, 4, 4, "#B8323C"), R(x + 7 + k * 11, top - 6, 2, 2, "#E8573F"));
    s.push(T(x + 38, top + 17, `${c} pricks`, 10, "#FFF3C4"), T(x + 38, top + 30, `step ${i}`, 9, "#CFC4AC"));
  });
  s.push(R(ELAND.x, ELAND.top, ELAND.w, 206 - ELAND.top, "#4A3424"), R(ELAND.x, ELAND.top, ELAND.w, 4, "#8A8F9C"), T(ELAND.x + 44, ELAND.top + 17, "landing", 10, "#FFF3C4"));
  f.chalk.forEach((value, i) => {
    const box = i === n ? { x: ELAND.x + 50, y: ELAND.top - 30 } : { x: ESX[i] + 42, y: ETOP(i) - 30 };
    const pending = f.i === i && !reveal;
    if (value === null && f.i !== i) return;
    s.push(R(box.x - 1.5, box.y - 1.5, 31, 23, "#2A1C10"), R(box.x, box.y, 28, 20, "#F3E9D2"), T(box.x + 14, box.y + 15, pending || value === null ? "?" : String(value), 12, pending ? "#7A2430" : "#2A1C10", "middle", 700));
  });
  if (f.i !== undefined && f.one !== undefined && f.two !== undefined) {
    const at = f.i, dest = at === n ? { x: ELAND.x + 64, y: ELAND.top - 30 } : { x: ESX[at] + 56, y: ETOP(at) - 30 };
    const best = Math.min(f.one, f.two);
    ([[at - 1, f.one], [at - 2, f.two]] as const).forEach(([src, val], k) => {
      const from = { x: ESX[src] + 56, y: ETOP(src) - 30 }, win = reveal && val === best;
      const color = !reveal ? "#FFF3C4" : win ? "#8BE29E" : "#8A8F9C";
      s.push(P(`M${from.x} ${from.y} Q${(from.x + dest.x) / 2} ${Math.min(from.y, dest.y) - 14 - k * 16} ${dest.x} ${dest.y}`, color, 2.4, win || !reveal ? undefined : "5 4"));
      s.push(T(10, 28 + k * 17, `from step ${src}: ${f.chalk[src]} + ${cost[src]} = ${val}${win ? "  keep" : ""}`, 11, color, "start", 700));
      if (k === 1) s.push(T(10, 62, `${at === n ? "landing" : `step ${at}`} = ${reveal ? best : "?"}`, 11, reveal ? "#F2C14E" : "#FFF3C4", "start", 700));
    });
  }
  if (f.route) {
    for (let i = 0; i < f.route.length - 1; i++) {
      const p = eStand(f.route[i], n), q = eStand(f.route[i + 1], n);
      s.push(P(`M${p.x + 6} ${p.y + 10} Q${(p.x + q.x) / 2 + 6} ${Math.min(p.y, q.y) - 26} ${q.x + 6} ${q.y + 10}`, "#8BE29E", 3));
    }
    const end = eStand(n, n);
    s.push(...knight(end.x - 6, end.y - 4, 1.6));
  }
  s.push(mole(4, 180, 2.4));
  return s;
}

/** Validation for the public Forest teaching visuals (presentation only, never grading). */
export function validateForestVisual(v: ForestVisual): void {
  if (v.kind === "forest-intro") {
    if (!FOREST_INTRO_ACTIONS[v.actor]?.includes(v.action)) throw new Error(`Unknown Forest intro beat ${v.actor}/${v.action}`);
  } else if (v.kind === "forest-tree") {
    if (!v.nodes.length || v.upto < 1 || v.upto > v.order.length || v.prevUpto > v.upto) throw new Error("Forest tree frame out of range");
  } else if (v.kind === "forest-stairs") {
    if (v.cost.length !== 3 || v.chalk.length !== v.cost.length + 1) throw new Error("Forest stairs frame must show 3 steps + the landing");
  }
}
export const isForestVisual = (v: { kind: string }): v is ForestVisual => v.kind.startsWith("forest-");
