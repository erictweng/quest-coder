/**
 * Hashbury's town plan, computed once and deterministic (seeded): which house sits where, the lane plates, the
 * house-number chains, the furniture by the east gate and the townsfolk. Ported from the approved map mockup
 * (~/.hermes/cache/scratch/qc-hashbury/map, v2). Everything is reserved as a rectangle first, so nothing overlaps a
 * boss building, its label, a street or another house.
 */
import { HASHBURY, HASHBURY_BOSSES, LANES, RIVER_ARM, hashburyStreets, laneNorth, laneX, segDist, stopOf, type Rect, type Street } from "./hashbury.ts";
import { HOUSE_KEYS, gridDims } from "./hashbury-sprites.ts";
import { FOG_SIGNS, REGION_SLOTS, seeded, type Point } from "./world-map.ts";

export type Placed = { name: string; x: number; y: number; scale: number; cls?: "lod-mid" | "lod-near"; lane?: number; no?: number };
export type TownPlan = {
  streets: Street[];
  /** Houses and furniture in drawing order (sorted by y, so lower things overlap higher ones). */
  items: Placed[];
  plates: { lane: number; x: number; y: number }[];
  /** House numbers along each chain ("5·3" = Lane 5, third house), shown only when zoomed in. */
  numbers: { x: number; y: number; t: string }[];
  notes: { x: number; y: number; text: string }[];
  /** Houses on each lane before the boss's door (its house number is this + 1). */
  chains: Record<number, number>;
  towers: Point[];
  stones: Point[];
  gate: Point; machine: Point; plaque: Point; post: Point; dir: Point;
  bossRects: Rect[];
  labelRects: Rect[];
  /** Trees around the walls (outside the town, off the river and roads). */
  trees: Point[];
};

/** Boss buildings are drawn 5× (5 screen px per sprite pixel at zoom 1). */
export const BOSS_SCALE = 5;
const tagW = (t: string) => Math.round(t.length * 7.6 + 24);
/** The longest tag a boss can show (reserved whatever its state, so the plan never depends on progress). */
export const bossTagText = (n: number) => `▶ ${n} · ${HASHBURY_BOSSES[n - 1].tag}${n === 9 ? " · Finale" : ""}`;

const rect = (x0: number, y0: number, x1: number, y1: number, tag = ""): Rect & { tag: string } => ({ x0, y0, x1, y1, tag });
const boxAt = (x: number, y: number, w: number, h: number, tag = "") => rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, tag);
const hit = (a: Rect, b: Rect, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m;

/** The building and label boxes of boss `n` (1-9), centred on its stop. */
export function bossBoxes(n: number) {
  const b = HASHBURY_BOSSES[n - 1], p = stopOf(b), d = gridDims(b.sprite);
  const bw = d.w * BOSS_SCALE + 8, bh = d.h * BOSS_SCALE + 8, tw = tagW(bossTagText(n));
  const nh = bh + 6 + 24, top = p.y - nh / 2;
  return { bld: rect(p.x - bw / 2, top, p.x + bw / 2, top + bh), tag: rect(p.x - tw / 2, top + bh + 4, p.x + tw / 2, top + nh + 2), bw, bh };
}

function planTown(): TownPlan {
  const w = HASHBURY.walls, av = HASHBURY.avenue, pl = HASHBURY.plaza;
  const RES: (Rect & { tag?: string })[] = [];
  const isFree = (r: Rect, m = 2) => !RES.some((q) => hit(r, q, m));
  const streets = hashburyStreets();
  const plan: TownPlan = {
    streets, items: [], plates: [], numbers: [], notes: [], chains: {}, towers: [], stones: [], bossRects: [], labelRects: [], trees: [],
    gate: { x: 1300, y: 790 }, machine: { x: 1196, y: 740 }, plaque: { x: 1196, y: 688 }, post: { x: 1212, y: 878 }, dir: { x: 1206, y: 1016 }
  };
  const houses: Placed[] = [];
  const decos: Placed[] = [];
  // Reserve: walls, streets (+ kerb room), bosses and their labels.
  RES.push(rect(w.x0 - 40, w.y0 - 40, w.x1 + 40, w.y0 + 22, "wallN"), rect(w.x0 - 40, w.y1 - 20, w.x1 + 40, w.y1 + 40, "wallS"), rect(w.x0 - 40, w.y0, w.x0 + 22, w.y1, "wallW"), rect(w.x1 - 22, w.y0, w.x1 + 40, w.y1, "wallE"));
  streets.forEach((s) => RES.push(rect(s.x0 - 3, s.y0 - 3, s.x1 + 3, s.y1 + 3, "street")));
  HASHBURY_BOSSES.forEach((b) => {
    if (b.lane === 5) return;
    const bx = bossBoxes(b.n);
    RES.push({ ...bx.bld, tag: "boss" }, { ...bx.tag, tag: "bosstag" });
    plan.labelRects.push(bx.tag); plan.bossRects.push(bx.bld);
  });
  // Brass lane plates at each lane's mouth.
  for (let k = 0; k < LANES; k += 1) {
    const x = laneX(k), y = laneNorth(k) ? (k === 4 ? pl.y0 - 16 : av.y0 - 16) : av.y1 + 17;
    const r = boxAt(x, y, 64, 22, "plate");
    plan.plates.push({ lane: k, x, y }); RES.push(r); plan.labelRects.push(r);
  }
  // East gate furniture: gatehouse, the Address Office's hashing machine + plaque + signpost, the Town Directory.
  RES.push(boxAt(1300, 790, 118, 108, "gatehouse"), boxAt(1196, 740, 76, 72, "machine"));
  for (const [p, wd, ht] of [[plan.plaque, 104, 20], [plan.post, 130, 44], [plan.dir, 164, 208]] as const) {
    const r = boxAt(p.x, p.y, wd, ht, "label"); RES.push(r); plan.labelRects.push(r);
  }
  const cd = gridDims("cubby");
  RES.push(boxAt(HASHBURY.cubby.x, HASHBURY.cubby.y, cd.w * 4 + 8, cd.h * 4 + 26, "cubby"));
  const place = (name: string, x: number, y: number, scale: number, margin = 0) => {
    const d = gridDims(name), r = boxAt(x, y, d.w * scale, d.h * scale);
    if (!isFree(r, margin)) return null;
    RES.push(r); const it: Placed = { name, x, y, scale }; houses.push(it); return it;
  };
  // Notes first, so the chains flow around them.
  const note = (x: number, y: number, wd: number, ht: number, text: string) => { const r = boxAt(x, y, wd, ht); if (isFree(r, 2)) { RES.push(r); plan.notes.push({ x, y, text }); } };
  note(842, 1098, 116, 36, "Lane 5 is full. Next house: out the gate ↙");
  note(540, 897, 112, 48, "No searching every street. Ask the Address Office.");
  // Chains: houses down each lane from the avenue towards its boss, numbered like a linked list.
  const fillChain = (k: number, sgn: number, commit: boolean, off = 0) => {
    const x = laneX(k), N = laneNorth(k), chain: (Placed & { r: Rect; hw: number; hh: number })[] = [], tmp: Rect[] = [];
    let y = N ? (k === 4 ? pl.y0 : av.y0) - 30 : av.y1 + 30;
    const r2 = seeded(500 + k * 7 + (sgn > 0 ? 1 : 0));
    for (let n = 0, tries = 0; n < 9 && tries < 40; tries += 1) {
      const name = HOUSE_KEYS[Math.floor(r2() * HOUSE_KEYS.length)], d = gridDims(name), hw = d.w * 3, hh = d.h * 3;
      const cx = x + sgn * (19 + hw / 2), cy = N ? y - hh / 2 : y + hh / 2;
      const r = boxAt(cx, cy, hw, hh);
      if (r.y0 < w.y0 + 22 || r.y1 > w.y1 - 20) break;
      if (!isFree(r, 2) || tmp.some((q) => hit(r, q, 2))) {
        if (RES.some((q) => (q.tag === "boss" || q.tag === "bosstag") && hit(r, q, 2))) break;
        y = N ? y - 6 : y + 6;
        continue;
      }
      tmp.push(r); n += 1;
      chain.push({ name, x: cx, y: cy, scale: 3, lane: k, no: off + chain.length + 1, hw, hh, r });
      y = N ? r.y0 - 4 : r.y1 + 4;
    }
    if (commit) chain.forEach((it) => {
      RES.push(it.r);
      houses.push({ name: it.name, x: it.x, y: it.y, scale: 3, lane: k, no: it.no });
      plan.numbers.push({ x: it.x + (sgn > 0 ? -it.hw / 2 + 1 : it.hw / 2 - 1), y: it.y + it.hh / 2 - 7, t: `${k}·${it.no}` });
    });
    return chain.length;
  };
  for (let k = 0; k < LANES; k += 1) {
    const e = fillChain(k, 1, false), wv = fillChain(k, -1, false);
    let n = fillChain(k, e >= wv ? 1 : -1, true);
    if (k === 5) n += fillChain(k, e >= wv ? -1 : 1, true, n); // the full lane: houses on both sides
    plan.chains[k] = n;
  }
  // Landmarks that need a free spot (the first candidate that fits).
  const special = (name: string, scale: number, cands: number[][], margin = 0) => { for (const [x, y] of cands) if (place(name, x, y, scale, margin)) return; };
  special("hall", 3, [[612, 690], [612, 700], [616, 960], [700, 980], [1000, 1040]], 2);
  special("well", 3, [[1010, 770], [1050, 900], [700, 900], [520, 900]]);
  special("tent", 3, [[1060, 700], [1064, 720], [940, 740]]);
  special("cart", 3, [[580, 790], [600, 860], [660, 790]]);
  // Market stalls + lamps along the avenue, then infill houses, gardens and trees.
  const deco = (name: string, x: number, y: number, scale: number) => { const d = gridDims(name), r = boxAt(x, y, d.w * scale, d.h * scale); if (!isFree(r, 1)) return false; RES.push(r); decos.push({ name, x, y, scale }); return true; };
  ([[1084, 786, "stall"], [940, 786, "stallB"], [796, 862, "stallG"], [1010, 864, "stall"], [652, 786, "stallB"], [580, 864, "stallG"], [724, 864, "stall"]] as const).forEach(([x, y, n]) => deco(n, x, y, 3));
  for (let k = 0; k < LANES; k += 1) { const x = laneX(k); [[x + 18, 796], [x - 18, 852]].forEach(([lx, ly]) => deco("lamp", lx, ly, 3)); }
  [[1258, 862], [1268, 718], [905, 712], [1040, 1108], [600, 980]].forEach(([x, y]) => deco("barrel", x, y, 3));
  [[1250, 760], [1100, 1112], [612, 1000]].forEach(([x, y]) => deco("crate", x, y, 3));
  const rnd2 = seeded(77);
  const pick = () => HOUSE_KEYS[Math.floor(rnd2() * HOUSE_KEYS.length)];
  for (let y = w.y0 + 36; y < w.y1 - 20; y += 22) {
    for (let x = w.x0 + 34; x < w.x1 - 30; x += 22) {
      const jx = x + Math.round((rnd2() - 0.5) * 6), jy = y + Math.round((rnd2() - 0.5) * 4), roll = rnd2();
      if (roll < 0.86) place(pick(), jx, jy, 3);
      else if (roll < 0.95) deco("tree", jx, jy, 3);
      else deco("bed", jx, jy + 6, 4);
    }
  }
  // Townsfolk on the streets (hidden when zoomed far out).
  [[1150, 826], [1030, 820], [964, 830], [720, 822], [600, 828], [500, 820], [1120, 760], [976, 760], [760, 930], [760, 1010], [656, 900], [904, 878], [870, 778], [1088, 930]]
    .forEach(([x, y], i) => decos.push({ name: "folk" + (i % 5), x, y, scale: 3, cls: "lod-mid" }));
  plan.items = [...decos, ...houses].sort((a, b) => a.y - b.y);
  plan.towers = [[w.x0 + 8, w.y0 + 2], [w.x1 - 8, w.y0 + 2], [w.x0 + 8, w.y1 - 6], [w.x1 - 8, w.y1 - 6], [880, w.y0 + 2], [w.x0 + 8, 660], [w.x0 + 8, 1000], [1060, w.y1 - 6], [560, w.y1 - 6]].map(([x, y]) => ({ x, y: y - 18 }));
  plan.stones = [[958, 1240], [986, 1258], [1014, 1238], [1042, 1258], [1070, 1240]].map(([x, y]) => ({ x: x - 128, y }));
  plan.trees = hashTrees();
  return plan;
}

/** Trees around Hashbury: outside the walls, off the river, clear of stops, signs and the roads. */
function hashTrees(): Point[] {
  const rnd = seeded(311), out: Point[] = [], w = HASHBURY.walls;
  const keep = [...HASHBURY_BOSSES.map(stopOf), HASHBURY.sign, HASHBURY.bridge, REGION_SLOTS[0].town, ...FOG_SIGNS.map((f) => f.at)];
  for (let k = 0; k < 140 && out.length < 34; k += 1) {
    const p = { x: Math.round(240 + rnd() * 1140), y: Math.round(330 + rnd() * 1000) };
    if (p.x > w.x0 - 50 && p.x < w.x1 + 50 && p.y > w.y0 - 60 && p.y < w.y1 + 50) continue;
    let d = 99;
    for (let i = 0; i < RIVER_ARM.length - 1; i += 1) d = Math.min(d, segDist(p, RIVER_ARM[i], RIVER_ARM[i + 1]));
    if (d < 50) continue;
    if (keep.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < 110)) continue;
    if (Math.abs(p.y - 830) < 70 && ((p.x > 1290 && p.x < 1760) || p.x < 470)) continue;
    if (Math.abs(p.x - 880) < 190 && p.y < 470) continue;
    if (Math.abs(p.x - 760) < 60 && p.y > 1140 && p.y < 1200) continue;
    out.push(p);
  }
  return out;
}

let cached: TownPlan | null = null;
/** The town plan (computed on first use, then cached; identical on every device). */
export function hashburyTown(): TownPlan {
  if (!cached) cached = planTown();
  return cached;
}

/** The gold "walk straight there" route: east gate → along the avenue → straight down the lane → the door. */
export function routeTo(n: number): Point[] {
  const b = HASHBURY_BOSSES[n - 1], x = b.lane === 5 ? HASHBURY.southGate.x : laneX(b.lane);
  const pts: Point[] = [{ x: 1290, y: 824 }, { x, y: 824 }];
  if (b.lane === 5) { const f = stopOf(b); pts.push({ x, y: 1170 }, { x: f.x + 20, y: 1180 }); }
  else { const bx = bossBoxes(n); pts.push({ x, y: laneNorth(b.lane) ? bx.tag.y1 + 4 : bx.bld.y0 - 2 }); }
  return pts;
}

