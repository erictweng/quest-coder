/**
 * Home world map: pure geometry and the code-drawn parchment terrain.
 * Everything here is deterministic (seeded), so the same map draws on every device and in tests.
 */

import { HASHBURY, FERRY_POOL, RIVER_ARM, hashburyStreets, segDist, type Street } from "./hashbury.ts";

export const CELL = 8;
/**
 * The world was widened 1,120 px (140 cells) west for Hashbury (Region 1). Everything that existed before keeps its
 * shape: slots are shifted by SHIFT and the old terrain formulas read `x - SHIFT_CELLS`.
 */
export const SHIFT_CELLS = 140;
export const SHIFT = SHIFT_CELLS * CELL; // 1120
export const GRID_W = 470;
export const GRID_H = 200;
export const WORLD_W = GRID_W * CELL; // 3760
export const WORLD_H = GRID_H * CELL; // 1600
export const ZOOM_MIN = 0.45;
export const ZOOM_MAX = 1.8;

export type Point = { x: number; y: number };

/** Where a region sits on the world (world px): its sign, its town, and the questline path (quests then boss). */
export type RegionSlot = { centre: Point; sign: Point; town: Point; path: Point[] };

const sh = (x: number, y: number): Point => ({ x: x + SHIFT, y });

/**
 * Slots for the pack regions, in pack order. Hashbury (Region 1) is drawn from lib/hashbury.ts, not a slot.
 * Slot 0 is the Forest of Patience (a side quest since Hashbury); slot 1 the Spun Vault (Region 2).
 */
export const REGION_SLOTS: RegionSlot[] = [
  {
    centre: sh(944, 832),
    sign: sh(900, 590),
    town: sh(620, 1000),
    path: [sh(760, 900), sh(880, 800), sh(1020, 890), sh(1110, 960), sh(1240, 900), sh(1170, 740)]
  },
  {
    // The Spun Vault (in the peaks). Stops step up and down so their labels don't collide.
    centre: sh(1690, 400),
    sign: sh(1640, 190),
    town: sh(1360, 540),
    path: [sh(1500, 450), sh(1640, 330), sh(1800, 440), sh(1880, 380), sh(1940, 330), sh(1990, 290)]
  }
];

/**
 * Tutorial Island: its own island in the southern sea, apart from the region chain. The sign names the category;
 * each questline (and the optional side boss) gets a flag on the island, in play order.
 */
export const ISLAND_SLOT: { centre: Point; sign: Point; dock: Point; stops: Point[] } = {
  centre: sh(2330, 1330),
  sign: sh(2300, 1150),
  dock: sh(2160, 1400),
  stops: [sh(2210, 1300), sh(2300, 1250), sh(2400, 1300), sh(2470, 1380), sh(2330, 1420), sh(2420, 1450)]
};

/** Undiscovered places shown under the fog (signs only). The Fens lie west of Hashbury, past the new strip. */
export const FOG_SIGNS: { name: string; at: Point }[] = [
  { name: "??? Peaks", at: sh(1720, 230) },
  { name: "??? Bay", at: sh(2270, 900) },
  { name: "??? Hollow", at: sh(640, 1450) },
  { name: "??? Fens", at: { x: 170, y: 700 } }
];

/**
 * Positions for a questline of `count` stops (the last is the boss). Uses the slot's points directly when they fit;
 * longer questlines are spread evenly along the same path.
 */
export function questlinePoints(slot: RegionSlot, count: number): Point[] {
  if (count <= 0) return [];
  const boss = slot.path[slot.path.length - 1];
  const quests = slot.path.slice(0, -1);
  const needed = count - 1;
  if (needed <= quests.length) return [...quests.slice(0, needed), boss];
  const out: Point[] = [];
  for (let i = 0; i < needed; i += 1) {
    const t = needed === 1 ? 0 : (i / (needed - 1)) * (quests.length - 1);
    const a = quests[Math.floor(t)];
    const b = quests[Math.min(quests.length - 1, Math.floor(t) + 1)];
    const f = t - Math.floor(t);
    out.push({ x: Math.round(a.x + (b.x - a.x) * f), y: Math.round(a.y + (b.y - a.y) * f) });
  }
  return [...out, boss];
}

export type Camera = { cx: number; cy: number; zoom: number };

/** Keep the camera inside the world for a viewport of `w`×`h` px. */
export function clampCamera(cam: Camera, w: number, h: number): Camera {
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, cam.zoom));
  const halfW = w / 2 / zoom;
  const halfH = h / 2 / zoom;
  const cx = halfW * 2 >= WORLD_W ? WORLD_W / 2 : Math.min(WORLD_W - halfW, Math.max(halfW, cam.cx));
  const cy = halfH * 2 >= WORLD_H ? WORLD_H / 2 : Math.min(WORLD_H - halfH, Math.max(halfH, cam.cy));
  return { cx, cy, zoom };
}

/** World px → screen px inside the map viewport. */
export function toScreen(p: Point, cam: Camera, w: number, h: number): Point {
  return { x: w / 2 + (p.x - cam.cx) * cam.zoom, y: h / 2 + (p.y - cam.cy) * cam.zoom };
}

export function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Draws the parchment world into RGBA pixels (GRID_W × GRID_H, one pixel per cell; scaled up with
 * `image-rendering: pixelated`). Land far from every discovered region is under warm-grey fog; Hashbury always
 * clears its own patch. East of the widening, the old formulas run on `xo = x - SHIFT_CELLS`, so the Forest, the
 * peaks, the bay and the island keep their shapes.
 */
export function drawTerrain(discovered: Point[], island?: Point): Uint8ClampedArray<ArrayBuffer> {
  const rnd = seeded(7);
  const grid: number[][] = [];
  for (let y = 0; y <= 40; y += 1) { grid.push([]); for (let x = 0; x <= 66; x += 1) grid[y].push(rnd()); }
  const sm = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, s: number) => {
    const gx = x / s, gy = y / s;
    const x0 = ((Math.floor(gx) % 66) + 66) % 66, y0 = ((Math.floor(gy) % 40) + 40) % 40;
    const fx = sm(gx - Math.floor(gx)), fy = sm(gy - Math.floor(gy));
    const a = grid[y0][x0], b = grid[y0][x0 + 1], c = grid[y0 + 1][x0], d = grid[y0 + 1][x0 + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const forestAt = REGION_SLOTS[0].centre;
  const forest = { x: forestAt.x / CELL, y: forestAt.y / CELL };
  const isle = island ? { x: island.x / CELL, y: island.y / CELL } : null;
  const hb = HASHBURY.fog;
  const disc = [{ x: hb.at.x / CELL, y: hb.at.y / CELL, r: hb.r, sx: hb.sx }, ...discovered.map((p) => ({ x: p.x / CELL, y: p.y / CELL, r: 58, sx: 1.25 }))];
  const arm = RIVER_ARM.map((p) => ({ x: p.x / CELL, y: p.y / CELL }));
  const ferry = { x: FERRY_POOL.x / CELL, y: FERRY_POOL.y / CELL };
  const W = HASHBURY.walls;
  const wl = { x0: W.x0 / CELL, y0: W.y0 / CELL, x1: W.x1 / CELL, y1: W.y1 / CELL };
  const av = HASHBURY.avenue, sg = HASHBURY.southGate;
  const streets: Street[] = hashburyStreets();
  const inR = (px: number, py: number, r: Street) => px >= r.x0 && px < r.x1 && py >= r.y0 && py < r.y1;
  const out = new Uint8ClampedArray(new ArrayBuffer(GRID_W * GRID_H * 4));
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const xo = x - SHIFT_CELLS; // the column on the pre-widening map
      const px = x * CELL + 4, py = y * CELL + 4; // cell centre in world px
      const n = noise(xo, y, 14) * 0.7 + noise(xo * 3.1, y * 3.1, 14) * 0.3;
      const sp = rnd();
      // The old east sea and south coast, plus a thin sea strip along the new west edge.
      const sea = xo > 250 - noise(xo, y, 9) * 26 || y > 176 + noise(xo, y, 7) * 12 || x < 3 + noise(xo, y, 9) * 7;
      let river = Math.abs(y - (60 + xo * 0.42 + Math.sin(xo / 13) * 9)) < 2.2 && xo > 60 && xo < 255;
      let flood = false;
      if (!river && x < 215) {
        // The new arm: between Hashbury and the woods, along the south wall, a flood pool at Old Ned's Ferry.
        const p = { x, y: y + Math.sin(x / 9) * 0.9 };
        let d = 99;
        for (let i = 0; i < arm.length - 1; i += 1) d = Math.min(d, segDist(p, arm[i], arm[i + 1]));
        const fd = Math.hypot((x - ferry.x) / 1.8, y - ferry.y);
        river = d < 2.2 || (fd < 6 && d < 5.5);
        flood = river && fd < 6;
      }
      const mountain = y < 52 - noise(xo, y, 10) * 18 && xo > 120;
      const woods = Math.hypot((x - forest.x) / 1.35, y - forest.y) < 44 + noise(xo, y, 8) * 14;
      const isleD = isle ? Math.hypot((x - isle.x) / 1.6, y - isle.y) - noise(xo, y, 5) * 5 : 99;
      // Hashbury: walls with corner towers, three gates, the avenue + 9 lanes + the square, yards.
      const inTown = x >= wl.x0 && x < wl.x1 && y >= wl.y0 && y < wl.y1;
      const onWall = inTown && (x < wl.x0 + 2 || x >= wl.x1 - 2 || y < wl.y0 + 2 || y >= wl.y1 - 2);
      const onAvenue = py >= av.y0 && py < av.y1;
      const gate = onWall && ((onAvenue && (x < wl.x0 + 2 || x >= wl.x1 - 2)) || (px >= sg.x - 8 && px < sg.x + 8 && y >= wl.y1 - 2));
      const tower = inTown && (x < wl.x0 + 4 || x >= wl.x1 - 4) && (y < wl.y0 + 4 || y >= wl.y1 - 4);
      const roadOut = !inTown && ((onAvenue && ((px >= W.x1 && px < 1372) || (px < W.x0 && px > 380))) || (px >= sg.x - 8 && px < sg.x + 8 && py >= W.y1 && py < 1206));
      let street: Street | null = null;
      if (inTown && !onWall) for (const st of streets) if (inR(px, py, st)) { street = st; break; }
      let col: string;
      // Tutorial Island: a sandy-edged grass island in the sea (only drawn when the island is on the map).
      if (isle && isleD < 14) col = isleD > 11.5 ? (sp < 0.2 ? "#D9C08A" : "#E8D4A8") : sp < 0.12 ? "#5E7A3E" : n > 0.55 ? "#6E8A4C" : "#83995C";
      else if (sea) col = sp < 0.1 ? "#9DB8BE" : n > 0.55 ? "#7FA0A8" : "#8AABB2";
      else if (river) col = flood ? (sp < 0.3 ? "#5E7F8C" : (x + y) % 5 === 0 ? "#8FB3BF" : "#6F95A3") : sp < 0.25 ? "#5E7F8C" : "#6F95A3";
      else if (tower) col = (x + y) % 2 ? "#5A5E6B" : "#4A4D59";
      else if (gate) col = (x + y) % 2 ? "#BCA77B" : "#CDB98E";
      else if (onWall) col = y < wl.y0 + 1 || y >= wl.y1 - 1 || x < wl.x0 + 1 || x >= wl.x1 - 1 ? ((x + y) % 2 ? "#6E7280" : "#3C3A47") : sp < 0.3 ? "#8A8F9C" : "#9AA0AD";
      else if (street) {
        if (street.kind === "plaza") col = (x + y) % 4 === 0 || (x - y + 400) % 4 === 0 ? "#D3BE90" : "#E9D9B0";
        else if (street.kind === "avenue" && (py < av.y0 + 8 || py >= av.y1 - 8)) col = x % 2 ? "#9C8660" : "#A8926A";
        else col = sp < 0.08 ? "#AE9970" : (x + y) % 2 ? "#CDB98E" : "#BCA77B";
      }
      else if (roadOut) col = sp < 0.2 ? "#B9A57A" : "#C9AF7C";
      else if (inTown) col = n > 0.58 ? (sp < 0.18 ? "#8E9F59" : "#A7B46E") : sp < 0.08 ? "#B9A57A" : n > 0.48 ? "#CFC293" : "#DDCDA2";
      else if (mountain) col = n > 0.62 ? "#F4E8CC" : n > 0.45 ? "#A88B62" : "#8A6C47";
      else if (woods && n > 0.42) col = sp < 0.14 ? "#4E6B34" : n > 0.6 ? "#6E8A4C" : "#83995C";
      else col = sp < 0.05 ? "#C9AF7C" : n > 0.55 ? "#E0C998" : n > 0.4 ? "#E8D4A8" : "#EEDDB4";
      if (!sea && !river && !mountain && xo > 238 && xo < 252 && sp < 0.6) col = "#5B4632";
      let [r, g, b] = hex(col);
      // The island clears a smaller patch of fog than a region does.
      const d = Math.min(...disc.map((c) => Math.hypot((x - c.x) / c.sx, y - c.y) + (58 - c.r)), isle ? Math.hypot((x - isle.x) / 1.25, y - isle.y) + 28 : 999, 999);
      const fog = Math.min(1, Math.max(0, (d - 58) / 22));
      if (fog > 0 && rnd() < fog * 1.15) {
        const f = 122 + Math.floor(noise(xo, y, 6) * 26) - (sp < 0.12 ? 18 : 0);
        r = f; g = f - 4; b = f - 12;
      }
      const i = (y * GRID_W + x) * 4;
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
  }
  return out;
}

/** Trees scattered around a region, kept clear of its stops. */
export function treesAround(slot: RegionSlot, stops: Point[], count = 46): Point[] {
  const rnd = seeded(99);
  const clear = [...stops, slot.town, slot.sign];
  const out: Point[] = [];
  for (let k = 0; k < count; k += 1) {
    const a = rnd() * Math.PI * 2;
    const r = 60 + rnd() * 300;
    const p = { x: Math.round(slot.centre.x + Math.cos(a) * r * 1.35), y: Math.round(slot.centre.y + Math.sin(a) * r * 0.9) };
    if (clear.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < 95)) continue;
    out.push(p);
  }
  return out;
}

/**
 * Mildly ripped bottom edge for a sheet of `w`×`h` px: a stepped ragged edge with one deeper bite, two small side
 * nicks and a dog-eared bottom-right corner. Returns a CSS `polygon()`.
 */
export const TEAR = 10;
export const DOG_EAR = 28;
export function tornEdge(w: number, h: number): string {
  const rnd = seeded(4242);
  const steps = [0, 0, 2, 4, 4, 6, 8];
  const pts = ["0 0", `${w}px 0`];
  const nickR = Math.round(h * 0.38), nickL = Math.round(h * 0.64);
  pts.push(`${w}px ${nickR - 7}px`, `${w - 6}px ${nickR}px`, `${w}px ${nickR + 5}px`);
  pts.push(`${w}px ${h - TEAR - DOG_EAR}px`, `${w - DOG_EAR}px ${h - TEAR}px`);
  const bite = Math.round(w * 0.3);
  for (let x = w - DOG_EAR; x > 0; x -= 12) {
    let o = steps[Math.floor(rnd() * steps.length)];
    if (Math.abs(x - bite) < 14) o = TEAR + 4;
    const y = h - o;
    pts.push(`${x}px ${y}px`, `${Math.max(0, x - 12)}px ${y}px`);
  }
  pts.push(`0 ${h - TEAR + 4}px`, `0 ${nickL + 6}px`, `7px ${nickL}px`, `0 ${nickL - 5}px`);
  return `polygon(${pts.join(",")})`;
}

/** Thickness of the paper roll under the top bar: thin when the map is open, thickest when it is wound away. */
export const ROLL_MIN = 10;
export const ROLL_MAX = 28;
/** Default dark gap under the bottom of the oak frame; the page passes the gap above the top bar so they match. */
export const FRAME_GAP = 14;

/** How far the page must scroll to roll the map up, and how much page there is in total. */
export function rollMetrics({ viewportH, navH, peek, tabBar, bulletinH, gap = FRAME_GAP }: { viewportH: number; navH: number; peek: number; tabBar: number; bulletinH: number; gap?: number }) {
  const mapH = Math.max(320, viewportH - navH + 4 - peek - tabBar);
  const roll = mapH + 14;
  // Room for the board once the roll is at its thickest: from under the roll down to the gap above the bottom edge.
  const room = viewportH - (navH - 4) - ROLL_MAX - gap - tabBar;
  const scrollHeight = viewportH + roll + Math.max(0, bulletinH - room);
  return { mapH, roll, scrollHeight };
}

/**
 * Progress of the roll (0 = map open, 1 = rolled away), the roll's thickness, and where the bulletin sits.
 * The bulletin hangs from the bottom of the roll: `bulletinY` = roll thickness − how far it has scrolled past,
 * so it follows the roll smoothly and never jumps when the roll finishes.
 */
export function rollState(scrollY: number, roll: number) {
  const y = Math.max(0, scrollY);
  const rolled = Math.min(roll, y);
  const progress = roll ? rolled / roll : 0;
  const rollH = Math.round(ROLL_MIN + progress * (ROLL_MAX - ROLL_MIN));
  const bulletinOffset = Math.max(0, y - roll);
  return { rolled, progress, bulletinOffset, rollH, bulletinY: rollH - bulletinOffset };
}
