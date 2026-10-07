/**
 * Hashbury's town sprites: char grids like components/medieval/sprites.tsx (one char = one pixel, "." transparent),
 * plus a few generators (houses with roofs, windows, doors, chimneys). Pure data, so the town planner can measure
 * them in unit tests. `smoke` = how many top rows are chimney smoke (drawn on their own layer so it can drift,
 * and stays still under prefers-reduced-motion).
 */
export type Grid = { rows: string[]; palette: Record<string, string>; smoke?: number };

const C = { stoneEdge: "#0F0E13", oak: "#5A3A22", oakLight: "#8A5E37", oakEdge: "#2A1A0E", parchment: "#F1E2BF", ink: "#22180F", gold: "#F2C14E", goldDark: "#9A6B12", emerald: "#5FD383", sapphire: "#7FB2F0", ember: "#F5A05A" };

type HouseShape = { w: number; roofH: number; bodyH: number; windows?: number[][]; doorX?: number; chimneys?: number[]; smoke?: string[]; timber?: boolean };

/** Roof triangle + timber body + windows + door (+ chimneys, + smoke rows on top). */
function genHouse(o: HouseShape): string[] {
  const w = o.w, rows: string[] = [], c = (w - 1) / 2;
  for (let i = 0; i < o.roofH; i += 1) {
    const half = ((i + 1) * (w / 2)) / o.roofH;
    let row = "";
    for (let x = 0; x < w; x += 1) {
      const dx = Math.abs(x - c);
      row += i === o.roofH - 1 ? "r" : dx <= half - 1.2 ? ((x + i) % 3 === 0 ? "Q" : "R") : dx <= half ? "r" : ".";
    }
    rows.push(row);
  }
  for (let j = 0; j < o.bodyH; j += 1) {
    let row = "";
    for (let x = 0; x < w; x += 1) row += x === 0 || x === w - 1 ? "." : x === 1 || x === w - 2 || j === o.bodyH - 1 ? "w" : o.timber && (x === Math.floor(c) || x === Math.ceil(c)) && j < o.bodyH - 4 ? "w" : "W";
    rows.push(row);
  }
  const set = (x: number, y: number, ch: string) => { if (y >= 0 && y < rows.length && x >= 0 && x < rows[y].length) rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1); };
  (o.windows ?? []).forEach(([x, y]) => { for (let a = 0; a < 2; a += 1) for (let b = 0; b < 2; b += 1) set(x + a, o.roofH + y + b, "b"); });
  const dx0 = o.doorX ?? Math.floor(c);
  for (let k = 1; k <= Math.min(3, o.bodyH - 1); k += 1) { set(dx0, o.roofH + o.bodyH - 1 - k, "d"); set(dx0 + 1, o.roofH + o.bodyH - 1 - k, "d"); }
  (o.chimneys ?? []).forEach((cx) => { for (let y = 0; y < Math.ceil(o.roofH * 0.65); y += 1) { set(cx, y, "k"); set(cx + 1, y, "k"); } });
  return o.smoke ? [...o.smoke, ...rows] : rows;
}
function compose(base: string[], over: string[], ox: number, oy: number): string[] {
  const h = Math.max(base.length, oy + over.length), w = Math.max(...base.map((r) => r.length), ox + Math.max(...over.map((r) => r.length)));
  const out: string[] = [];
  for (let y = 0; y < h; y += 1) {
    let row = "";
    for (let x = 0; x < w; x += 1) {
      const o2 = over[y - oy]?.[x - ox];
      const b = base[y]?.[x] ?? ".";
      row += o2 && o2 !== "." ? o2 : b;
    }
    out.push(row);
  }
  return out;
}
const SIGN = (icon: string[]) => ["oooooo..", "..o..o..", ".nnnnnn.", ...icon.map((r) => ".n" + r + "n."), ".nnnnnn."];
const HOUSE_PAL = (roof: string, roofHi: string, roofDark: string, win: string, wall?: string) => ({ r: roofDark, R: roof, Q: roofHi, w: C.oak, W: wall || "#E4CD9C", b: win, d: C.ink, k: "#8A3A2A", o: C.oakEdge, n: C.oak, P: "#F1E2BF", q: "#C9CDD6" });
function bld(o: HouseShape, icon: string[], iconPal: Record<string, string>, pal: Record<string, string>): Grid {
  const body = genHouse(o);
  const signY = (o.smoke ? o.smoke.length : 0) + o.roofH + 1;
  return { rows: compose(body.map((r) => r + "......"), SIGN(icon), o.w - 2, signY), palette: { ...pal, ...iconPal }, smoke: o.smoke?.length };
}
function canvas(W: number, H: number) {
  const g: string[][] = [];
  for (let y = 0; y < H; y += 1) g.push(Array(W).fill("."));
  const put = (x: number, y: number, ch: string) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = ch; };
  return { g, put, rows: () => g.map((r) => r.join("")) };
}

/** Tiny 3×5 pixel digits for the Cubby Wall's brass plates. */
const DIG: string[][] = [["111", "101", "101", "101", "111"], ["010", "110", "010", "010", "111"], ["111", "001", "111", "100", "111"], ["111", "001", "111", "001", "111"], ["101", "101", "111", "001", "001"], ["111", "100", "111", "001", "111"], ["111", "100", "111", "101", "111"], ["111", "001", "010", "010", "010"], ["111", "101", "111", "101", "111"]];

const S: Record<string, Grid> = {
  tree: { rows: ["....dd....", "...dGGd...", "..dGGgGd..", ".dGGgGGGd.", "..dGGGGd..", ".dGgGGGGd.", "dGGGGGgGGd", ".dddGGddd.", "....bb....", "....bb....", "...bbbb..."], palette: { d: "#1E6B3A", G: "#3FA862", g: "#8BE29E", b: C.oak } },
  bush: { rows: ["..dGGd..", ".dGgGGd.", "dGGGGgGd", ".dddddd."], palette: { d: "#1E6B3A", G: "#3FA862", g: "#8BE29E" } },
  lockGrey: { rows: ["..iiii..", ".i....i.", ".i....i.", "gggggggg", "gGGGGGGg", "gGGddGGg", "gGGddGGg", "gggggggg"], palette: { i: "#3C3A47", g: "#3C3A47", G: "#8A8F9C", d: C.stoneEdge } },
  checkGreen: { rows: ["......gg", ".....ggd", "g...ggd.", "gg.ggd..", ".gggd...", "..gd...."], palette: { g: "#1A8C4A", d: "#0F3D20" } },
  flagGreen: { rows: ["kRRRRRR.", "kRRGRRRR", "kRRRRRR.", "kRRRR...", "kRR.....", "k.......", "k.......", "k.......", "kk......"], palette: { k: C.oakEdge, R: "#2E8B57", G: "#CDEBC9" } },
  stall: { rows: ["RWRWRWRWRW", "RWRWRWRWRW", ".k......k.", ".kYYOOYYk.", ".kwwwwwwk.", ".k......k."], palette: { R: "#B8323C", W: "#F1E2BF", k: C.oak, w: "#7A4E2C", Y: C.gold, O: C.ember } },
  stallB: { rows: ["BWBWBWBWBW", "BWBWBWBWBW", ".k......k.", ".kGGRRGGk.", ".kwwwwwwk.", ".k......k."], palette: { B: "#2B5DA8", W: "#F1E2BF", k: C.oak, w: "#7A4E2C", G: "#5FD383", R: "#B8323C" } },
  stallG: { rows: ["GWGWGWGWGW", "GWGWGWGWGW", ".k......k.", ".kOOYYOOk.", ".kwwwwwwk.", ".k......k."], palette: { G: "#2E8B57", W: "#F1E2BF", k: C.oak, w: "#7A4E2C", Y: C.gold, O: C.ember } },
  stone: { rows: [".ss.", "sSSs", "sSSs", ".ss."], palette: { s: "#4A4D59", S: "#9AA0AD" } },
  lamp: { rows: [".y.", "yYy", ".y.", ".k.", ".k.", ".k.", ".k.", "kkk"], palette: { y: C.goldDark, Y: "#FFE08A", k: C.ink } },
  barrel: { rows: [".bb.", "bBBb", "kkkk", "bBBb", ".bb."], palette: { b: C.oak, B: C.oakLight, k: C.oakEdge } },
  crate: { rows: ["kkkkk", "kwkwk", "kkwkk", "kwkwk", "kkkkk"], palette: { k: C.oakEdge, w: "#9C6B2E" } },
  well: { rows: ["..rrrrrr..", ".rRRRRRRr.", "..k....k..", "..k.yy.k..", "..k.y..k..", "ssSSSSSSss", "sSddddddSs", "ssSSSSSSss"], palette: { r: "#7A1E25", R: "#B8323C", k: C.oakEdge, y: "#8A8F9C", s: "#4A4D59", S: "#9AA0AD", d: "#2E5A6B" } },
  tower: { rows: ["...gg...", "...rr...", "..rRRr..", ".rRRQRr.", "rRRRRRQr", "rrrrrrrr", "s.s..s.s", "ssssssss", "sSSSSSSs", "sSSddSSs", "sSSddSSs", "sSSSSSSs", "sSSSSSSs", "ssssssss"], palette: { g: "#B8323C", r: "#2C3647", R: "#5A6B8A", Q: "#8094B5", s: "#3C3A47", S: "#9AA0AD", d: C.ink } },
  tent: { rows: [".....k......", ".....RR.....", "....RWRW....", "...RWRWRW...", "..RWRWRWRW..", ".RWRWRWRWRW.", "RWRWRddWRWRW", "....kddk...."], palette: { R: "#B8323C", W: "#F1E2BF", k: C.oak, d: C.ink } },
  cart: { rows: ["..eeVeee..", ".eeeeeVee.", "kkkkkkkkkk", "kwwwwwwwwk", "kwwwwwwwwkh", ".oo....oo.h", "oOOo..oOOo."], palette: { e: "#FFF6DD", V: "#9E1F2A", k: C.oakEdge, w: "#2B5DA8", o: C.ink, O: "#8A8F9C", h: C.oak } },
  bed: { rows: ["gfgfgfg", "fgygfgy", "gfgfgfg"], palette: { g: "#3FA862", f: "#C2303B", y: C.gold } },
  bridge: { rows: ["kkkkkkkkkkkkkkkkkkkkkkkk", "wWwWwWwWwWwWwWwWwWwWwWwW", "wWwWwWwWwWwWwWwWwWwWwWwW", "kkkkkkkkkkkkkkkkkkkkkkkk"], palette: { k: C.oakEdge, w: C.oak, W: C.oakLight } },
  machine: {
    rows: ["..oooooooo........", "...oPPnPo.........", "....oPPo..........", ".....oo...........", "kkkkkkkkkkkkk.....", "kBBBBBBBBBBBk.....", "kBgGgBBBBgGgk.....", "kGGyGGBBGGyGGk....", "kBgGgBBBBgGgk.....", "kBBBBBnnBBBBk.....", "kBBBBnyynBBBkcc...", "kBBBBBnnBBBBccccc.", "kkkkkkkkkkkkk..cc.", ".k.........k...ttt", ".k.........k..tnnt", ".k.........k...ttt", "kkk.......kkk....."],
    palette: { o: C.oak, P: "#F1E2BF", n: C.ink, k: C.oakEdge, B: "#B88A3A", g: C.goldDark, G: C.gold, y: "#FFF3C4", c: "#8A8F9C", t: C.gold }
  }
};

// Townsfolk (4 × 7).
[["#B8323C", "#5A3A22"], ["#2B5DA8", "#22180F"], ["#2E8B57", "#C99A4E"], ["#7B4FB5", "#5A3A22"], ["#C2561F", "#E4CD9C"]].forEach(([c, h], i) => {
  S["folk" + i] = { rows: [".hh.", ".ss.", "cccc", "cCcc", "cccc", ".cc.", ".l.l"], palette: { h, s: "#F1C9A0", c, C: "#F1E2BF", l: C.ink } };
});

// Boss buildings.
S.alchemy = bld({ w: 15, roofH: 6, bodyH: 8, windows: [[3, 1], [10, 1]], doorX: 6, chimneys: [10], smoke: ["...........g...", "..........g.g..", "...........g..."] },
  [".FF.", "fFFf", "fFFf"], { F: "#5FD383", f: "#1A5C32", g: "#8BE29E" }, HOUSE_PAL("#7B4FB5", "#A47BDB", "#3E2463", "#8BE29E"));
S.shop = bld({ w: 15, roofH: 5, bodyH: 9, windows: [[3, 1], [10, 1], [3, 4]], doorX: 9 },
  [".yy.", "yYYy", ".yy."], { y: C.goldDark, Y: C.gold }, HOUSE_PAL("#2F7A6E", "#4FA394", "#174039", "#F2C14E"));
S.post = bld({ w: 17, roofH: 6, bodyH: 9, windows: [[3, 1], [7, 1], [12, 1], [3, 4], [12, 4]], doorX: 7, chimneys: [3] },
  ["eeee", "eVVe", "eeee"], { e: "#FFF6DD", V: "#9E1F2A" }, HOUSE_PAL("#2B5DA8", "#5B8BD6", "#14315E", "#BFD8F5"));
S.tavern = bld({ w: 19, roofH: 7, bodyH: 10, windows: [[3, 1], [8, 1], [14, 1], [3, 5], [14, 5]], doorX: 8, chimneys: [4, 13], smoke: ["....q........q.....", ".....q......q......"] },
  ["pPPp", "pPPp", ".pp."], { p: "#B8323C", P: "#F5A05A", q: "#B9BEC9" }, HOUSE_PAL("#9C6B2E", "#C99A4E", "#5A3A22", "#F2C14E"));
S.kitchen = bld({ w: 15, roofH: 6, bodyH: 8, windows: [[3, 1], [10, 1]], doorX: 6, chimneys: [3], smoke: ["...q...........", "..q.q..........", "...q..........."] },
  ["l..l", "llll", ".ll."], { l: "#3C3A47", q: "#B9BEC9" }, HOUSE_PAL("#C2561F", "#E8834A", "#6B2A0C", "#F2C14E"));

/** Bramble's Ticket Booth (boss 1, Lane 2): striped awning, pennant, a gold ticket in the window, the counter. */
S.booth = (() => {
  const { put, rows } = canvas(20, 17);
  // pennant pole + flag
  for (let y = 0; y < 5; y += 1) put(9, y, "k");
  [[10, 0], [11, 0], [12, 0], [10, 1], [11, 1], [10, 2]].forEach(([x, y]) => put(x, y, "F"));
  // striped awning, widening to a scalloped trim
  for (let y = 4; y < 8; y += 1) {
    const inset = 7 - y;
    for (let x = Math.max(0, inset); x < 20 - Math.max(0, inset); x += 1) put(x, y, Math.floor(x / 2) % 2 ? "W" : "R");
  }
  for (let x = 0; x < 20; x += 1) put(x, 8, x % 2 ? "." : Math.floor(x / 2) % 2 ? "W" : "R");
  // booth body: posts, ticket window, counter, door
  for (let y = 9; y < 17; y += 1) for (let x = 1; x < 19; x += 1) put(x, y, x === 1 || x === 18 || y === 16 ? "o" : "w");
  for (let y = 10; y < 13; y += 1) for (let x = 3; x < 12; x += 1) put(x, y, y === 10 || x === 3 || x === 11 ? "o" : "b");
  [[5, 11], [6, 11], [7, 11], [8, 11], [9, 11]].forEach(([x, y]) => put(x, y, "Y"));
  put(7, 11, "y");
  for (let x = 2; x < 13; x += 1) put(x, 13, "k");
  for (let y = 11; y < 16; y += 1) { put(14, y, "d"); put(15, y, "d"); }
  return { rows: rows(), palette: { k: C.oakEdge, F: C.gold, R: "#B8323C", W: "#F1E2BF", o: C.oakEdge, w: "#9C6B2E", b: "#3C2A1A", Y: C.gold, y: C.goldDark, d: C.ink } };
})();
S.loft = { rows: [".....GG.....", "....gGGg....", "....rrrr....", "...rRRRRr...", "..rRRQRRRr..", ".rRRRRRQRRr.", "rrrrrrrrrrrr", ".sSSSSSSSSs.", ".sShSShSShs.", ".sSpSSpSSps.", ".sSSSSSSSSs.", ".sShSShSShs.", ".sSpSSpSSps.", ".sSSSSSSSSs.", ".sShSSSSShs.", ".sSpSddSSps.", ".sSSSddSSSs.", ".ssssddssss."], palette: { G: "#C9CDD6", g: "#6E7280", r: "#14315E", R: "#3C5A8A", Q: "#5B7FB5", s: "#5A5E6B", S: "#C9B48A", h: C.ink, p: C.oakLight, d: C.ink } };
S.garden = (() => {
  const W = 19, H = 15, { g, rows } = canvas(W, H);
  const beds = ["r", "y", "v", "y", "v", "r", "v", "r", "y"];
  for (let y = 2; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const edge = y === 2 || y === H - 1 || x === 0 || x === W - 1;
    if (edge) { g[y][x] = (x + y) % 2 ? "h" : "H"; continue; }
    const bx = x - 1, by = y - 3;
    const inBedX = bx % 6 >= 1 && bx % 6 <= 4, inBedY = by >= 0 && by % 4 <= 2;
    if (inBedX && inBedY && by < 12) { const b = beds[Math.floor(by / 4) * 3 + Math.floor(bx / 6)]; g[y][x] = (x + y) % 2 ? b : "l"; }
    else g[y][x] = "a";
  }
  [[8, 0], [9, 0], [10, 0], [7, 1], [11, 1]].forEach(([x, y]) => (g[y][x] = "r"));
  [[7, 2], [11, 2]].forEach(([x, y]) => (g[y][x] = "k"));
  g[2][8] = "a"; g[2][9] = "a"; g[2][10] = "a";
  return { rows: rows(), palette: { h: "#1E6B3A", H: "#2E8B57", a: "#E9D9B0", l: "#3FA862", r: "#C2303B", y: C.gold, v: "#7B4FB5", k: C.oak } };
})();
S.ferry = (() => {
  const hut = genHouse({ w: 9, roofH: 4, bodyH: 5, windows: [[2, 1]], doorX: 5 });
  const jetty = ["wWwWwWwWwWwWwWwWwW", "wWwWwWwWwWwWwWwWwW", "k...k...k...k...k.", "k...k...k...k...k."];
  const boat = ["....p.....", "....p.....", ".nnnnnnnn.", "nNNNNNNNNn", ".nnnnnnnn."];
  const lamp = [".y.", "yYy", ".p.", ".p.", ".p.", ".p."];
  let g = compose([""], hut, 1, 0);
  g = compose(g, lamp, 12, 3);
  g = compose(g, jetty, 0, 9);
  g = compose(g, boat, 15, 8);
  return { rows: g, palette: { ...HOUSE_PAL("#2F6F7E", "#4F98A8", "#173A42", "#F2C14E"), k: "#2A1A0E", n: "#5A3A22", N: "#9C6B2E", y: C.goldDark, Y: C.gold, p: "#2A1A0E" } };
})();
/** The Cubby Wall: 9 columns of pigeonholes, brass plates 0-8 on top. The town in miniature: column k = Lane k. */
S.cubby = (() => {
  const COLS = 9, W = COLS * 4 + 1, rows: string[] = [];
  rows.push("." + "r".repeat(W - 2) + ".", "r".repeat(W), "R".repeat(W));
  rows.push("o".repeat(W));
  for (let dy = 0; dy < 5; dy += 1) { let r = "o"; for (let k = 0; k < COLS; k += 1) r += DIG[k][dy].split("").map((b) => (b === "1" ? "n" : "y")).join("") + "o"; rows.push(r); }
  rows.push("o".repeat(W));
  for (let rr = 0; rr < 3; rr += 1) {
    for (let dy = 0; dy < 3; dy += 1) { let r = "o"; for (let k = 0; k < COLS; k += 1) { const full = (k * 5 + rr * 3) % 4 !== 0; r += (dy === 1 && full ? "hPh" : dy === 2 && full ? "PPh" : "hhh") + "o"; } rows.push(r); }
    rows.push("o".repeat(W));
  }
  rows.push(".k" + ".".repeat(W - 4) + "k.", ".k" + ".".repeat(W - 4) + "k.");
  return { rows, palette: { r: "#7A1E25", R: "#B8323C", o: C.oak, h: "#2A1A0E", P: "#F1E2BF", y: "#FFD978", n: C.ink, k: C.oakEdge } };
})();
/** The east gatehouse: two round towers with banners, crenellated block, raised portcullis. */
S.gatehouse = (() => {
  const W = 28, H = 26, { put, rows } = canvas(W, H);
  for (const tx of [0, 19]) {
    for (let y = 0; y < 6; y += 1) for (let x = 0; x < 9; x += 1) { const half = (y + 1) * 0.8; if (Math.abs(x - 4) <= half) put(tx + x, y + 1, y === 5 ? "r" : (x + y) % 3 ? "R" : "Q"); }
    put(tx + 4, 0, "F"); put(tx + 5, 0, "F");
    for (let y = 7; y < H; y += 1) for (let x = 0; x < 9; x += 1) put(tx + x, y, x === 0 || x === 8 || y === H - 1 ? "s" : (x + y * 2) % 7 === 0 ? "G" : "S");
    put(tx + 4, 10, "d"); put(tx + 4, 11, "d"); put(tx + 4, 16, "d"); put(tx + 4, 17, "d");
  }
  for (let x = 9; x < 19; x += 1) { if (x % 2) put(x, 8, "s"); for (let y = 9; y < H; y += 1) put(x, y, y === 9 || y === H - 1 ? "s" : (x * 3 + y) % 6 === 0 ? "G" : "S"); }
  for (let y = 10; y < 15; y += 1) { put(10, y, "B"); put(17, y, "B"); }
  put(10, 15, "b"); put(17, 15, "b");
  for (let y = 14; y < H; y += 1) for (let x = 12; x < 16; x += 1) put(x, y, y < 16 ? (x % 2 ? "i" : "d") : "a");
  put(11, 15, "s"); put(16, 15, "s");
  for (let y = 16; y < H; y += 1) { put(11, y, "a"); put(16, y, "a"); }
  return { rows: rows(), palette: { s: "#3C3A47", S: "#9AA0AD", G: "#B9BEC9", d: "#16131C", i: "#5A5E6B", r: "#2C3647", R: "#5A6B8A", Q: "#8094B5", F: "#B8323C", B: "#B8323C", b: C.gold, a: "#CDB98E" } };
})();
/** Town hall with a clock tower. */
S.hall = (() => {
  const tower = ["...gg....", "...F.....", "....r....", "...rRr...", "..rRQRr..", ".rRRRRRr.", ".sSSSSSs.", ".sSyyySs.", ".sSykySSs", ".sSyyySs.", ".sSSSSSs.", ".sSdSdSs.", ".sSSSSSs."];
  const hall = genHouse({ w: 17, roofH: 5, bodyH: 7, windows: [[3, 1], [7, 1], [12, 1], [3, 4], [12, 4]], doorX: 7 });
  const g = compose(compose([""], hall, 0, tower.length - 3), tower, 4, 0);
  return { rows: g, palette: { ...HOUSE_PAL("#5A6B8A", "#8094B5", "#2C3647", "#F2C14E", "#C9C2B0"), g: "#B8323C", F: C.oakEdge, s: "#3C3A47", S: "#9AA0AD", y: "#FFF6DD", k: C.ink, d: "#16131C" } };
})();

// Ordinary houses: 4 roof colours × 5 shapes, two of the shapes with chimney smoke.
const ROOFS = [["#B8323C", "#D9545C", "#7A1E25"], ["#5A6B8A", "#8094B5", "#2C3647"], ["#C99A4E", "#E3BD72", "#7A5A2A"], ["#3F7A4A", "#5E9C68", "#1F4527"]];
const WALLS = ["#E4CD9C", "#F1E2BF", "#D9B98A"];
const SHAPES: HouseShape[] = [
  { w: 10, roofH: 4, bodyH: 5, windows: [[2, 1], [6, 1]], doorX: 4, chimneys: [6], smoke: ["........q.", ".......q..", "........q."] },
  { w: 9, roofH: 5, bodyH: 4, windows: [[2, 0]], doorX: 5, timber: false },
  { w: 12, roofH: 4, bodyH: 5, windows: [[2, 1], [8, 1]], doorX: 5, chimneys: [2], smoke: ["...q........", "..q.........", "...q........"] },
  { w: 8, roofH: 4, bodyH: 6, windows: [[2, 1]], doorX: 4, timber: true },
  { w: 11, roofH: 5, bodyH: 4, windows: [[2, 0], [7, 0]], doorX: 4 }
];
export const HOUSE_KEYS: string[] = [];
ROOFS.forEach((rf, ri) => SHAPES.forEach((shp, si) => {
  const name = `h${ri}${si}`;
  S[name] = { rows: genHouse(shp), palette: HOUSE_PAL(rf[0], rf[1], rf[2], (ri + si) % 3 ? C.gold : "#BFD8F5", WALLS[(ri + si) % 3]), smoke: shp.smoke?.length };
  HOUSE_KEYS.push(name);
}));

export const TOWN_SPRITES: Readonly<Record<string, Grid>> = S;

export function townSprite(name: string): Grid {
  const sp = S[name];
  if (!sp) throw new Error(`no town sprite "${name}"`);
  return sp;
}
/** Sprite size in pixels (cells). */
export function gridDims(name: string) {
  const sp = townSprite(name);
  return { w: Math.max(...sp.rows.map((r) => r.length)), h: sp.rows.length };
}

/** Warm grey for a locked building (state is shown by colour, never by opacity). */
export function toGrey(hex: string) {
  const v = parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11;
  const g = Math.round(46 + (v / 255) * 178);
  const h2 = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${h2(g)}${h2(g - 2)}${h2(g - 6)}`;
}

/** Horizontal runs of one colour (one SVG rect each). Rows `from`..`to` only, so smoke can be drawn apart. */
export function gridRuns(sp: Grid, opts: { grey?: boolean; from?: number; to?: number } = {}) {
  const out: { x: number; y: number; w: number; fill: string }[] = [];
  const from = opts.from ?? 0, to = opts.to ?? sp.rows.length;
  for (let y = from; y < to; y += 1) {
    const row = sp.rows[y];
    let x = 0;
    while (x < row.length) {
      const key = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === key) end += 1;
      const fill = sp.palette[key];
      if (key !== "." && fill) out.push({ x, y: y - from, w: end - x, fill: opts.grey ? toGrey(fill) : fill });
      x = end;
    }
  }
  return out;
}
