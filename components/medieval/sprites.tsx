import { MEDIEVAL as C } from "./tokens";
import { gridRuns, type Grid } from "../../lib/hashbury-sprites";

/**
 * Original code-drawn pixel sprites. Each row is a string; each character is one pixel looked up
 * in the sprite's palette ("." is transparent). Swappable later for drawn art at the same sizes.
 */
type Sprite = { rows: string[]; palette: Record<string, string> };

const IRON = { i: C.stoneEdge, I: "#B9BEC9", h: "#E3E6EC" };

export const SPRITES = {
  knight: {
    rows: [
      ".....gg.....",
      "....gGg.....",
      "...iiiiii...",
      "..iIIhhIIi..",
      ".iIIhIIIIIi.",
      ".iIkkkkkkIi.",
      ".iIIIIIIIIi.",
      ".iIIkIIkIIi.",
      ".iIIIIIIIIi.",
      "..iIIIIIIi..",
      "...iiiiii...",
      "..rrRRRRrr.."
    ],
    palette: { ...IRON, k: "#111014", g: C.goldDark, G: C.gold, r: "#7A1E25", R: "#B8323C" }
  },
  coin: {
    rows: ["..oooo..", ".oyyyyo.", "oyywyyyo", "oywyyyyo", "oyyyyyyo", "oyyyyyyo", ".oyyyyo.", "..oooo.."],
    palette: { o: C.goldDark, y: C.gold, w: "#FFF3C4" }
  },
  gem: {
    rows: ["..dddd..", ".dlllgd.", "dllggggd", "dggggggd", ".dggggd.", "..dggd..", "...dd..."],
    palette: { d: "#1A5C32", l: "#B8F5C8", g: C.emerald }
  },
  tree: {
    rows: ["....dd....", "...dGGd...", "..dGGgGd..", ".dGGgGGGd.", "..dGGGGd..", ".dGgGGGGd.", "dGGGGGgGGd", ".dddGGddd.", "....bb....", "....bb....", "...bbbb..."],
    palette: { d: "#1E6B3A", G: "#3FA862", g: "#8BE29E", b: C.oak }
  },
  castle: {
    rows: ["ss.ss..ss.ss", "ssssssssssss", "sSSSSSSSSSSs", "sSSSSrrSSSSs", "sSSSSrrSSSSs", "sSSSddddSSSs", "sSSddddddSSs", "sSSdkdkdkSSs", "sSSdkdkdkSSs", "sSSdkdkdkSSs", "ssssssssssss"],
    palette: { s: "#3C3A47", S: "#8A8F9C", d: "#16131C", k: "#5A5E6B", r: "#B8323C" }
  },
  lock: {
    rows: ["..iiii..", ".i....i.", ".i....i.", "gggggggg", "gGGGGGGg", "gGGddGGg", "gGGddGGg", "gggggggg"],
    palette: { i: "#B9BEC9", g: C.goldDark, G: C.gold, d: C.stoneEdge }
  },
  check: {
    rows: ["......gg", ".....ggd", "g...ggd.", "gg.ggd..", ".gggd...", "..gd...."],
    palette: { g: C.emerald, d: "#1A5C32" }
  },
  cross: {
    rows: ["rr....rr", ".rr..rr.", "..rrrr..", "..rrrr..", ".rr..rr.", "rr....rr"],
    palette: { r: C.ruby }
  },
  scroll: {
    rows: [".oooooooo.", "oppppppppo", ".pkkkkkkp.", ".pppppppp.", ".pkkkkkp..", ".pppppppp.", ".pkkkkkkp.", "oppppppppo", ".oooooooo."],
    palette: { o: C.oakLight, p: C.parchment, k: C.inkMuted }
  },
  sword: {
    rows: [".......h", "......hI", ".....hI.", "....hI..", ".g.hI...", "..gI....", "..bg....", ".b..g..."],
    palette: { h: "#E3E6EC", I: "#9AA0AD", g: C.gold, b: C.oak }
  },
  // Nav icons (top bar + phone tab bar).
  helm: {
    rows: ["....gg....", "...iiii...", "..iIIhIi..", ".iIIIIIIi.", ".ikkkkkki.", ".iIkIIkIi.", ".iIIIIIIi.", "..iIIIIi..", "...iiii..."],
    palette: { ...IRON, k: "#111014", g: C.gold }
  },
  map: {
    rows: ["oooooooooo", "oPpPPpPPpo", "oPgPPPbPPo", "oPggPbbPPo", "oPPgPPbrPo", "oPPPPPPrro", "oPpPPpPPPo", "oooooooooo"],
    palette: { o: C.oak, P: C.parchment, p: "#C9AF7C", g: "#4E6B34", b: "#6F95A3", r: "#B8323C" }
  },
  board: {
    rows: ["bbbbbbbbbb", "bOOOOOOOOb", "bOPPOOPPOb", "bOPPOOPPOb", "bOOOOOOOOb", "bOPPOOPPOb", "bOPPOOPPOb", "bOOOOOOOOb", "bbbbbbbbbb", ".b......b."],
    palette: { b: C.stoneEdge, O: C.oakLight, P: C.parchment }
  },
  party: {
    rows: ["..ii...ii..", ".iIIi.iIIi.", ".ikki.ikki.", ".iIIi.iIIi.", "..ii...ii..", ".rRRr.bBBb.", "rRRRRbBBBBb", "rRRRRbBBBBb"],
    palette: { i: C.stoneEdge, I: "#B9BEC9", k: "#111014", r: "#7A1E25", R: "#B8323C", b: "#1F4F99", B: C.sapphire }
  },
  flame: {
    rows: ["...r....", "..rr....", "..ror.r.", ".roor.r.", ".rooorr.", "royyoor.", "royyyor.", ".ryyyr..", "..rrr..."],
    palette: { r: "#B8323C", o: C.ember, y: C.gold }
  },
  chest: {
    rows: ["..........", ".llllllll.", "lLLLLLLLLl", "lLLLggLLLl", "kkkkggkkkk", "wwwwwwwwww", "wbwwwwwwbw", "wbwwwwwwbw", "kkkkkkkkkk"],
    palette: { l: "#5A3A22", L: "#8A5E37", g: C.gold, k: "#2A1A0E", w: "#7A4E2C", b: "#9AA3AD" }
  },
  house: {
    rows: ["....rr....", "...rRRr...", "..rRRRRr..", ".rRRRRRRr.", "rrrrrrrrrr", ".wWWWWWWw.", ".wWdWWbWw.", ".wWdWWWWw.", ".wwwwwwww."],
    palette: { r: "#7A1E25", R: "#B8323C", w: C.oak, W: "#E4CD9C", d: C.ink, b: C.sapphire }
  },
  target: {
    rows: ["...gg...", "..g..g..", ".g.gg.g.", "g.g..g.g", "g.g..g.g", ".g.gg.g.", "..g..g..", "...gg..."],
    palette: { g: C.gold }
  },
  banner: {
    rows: ["kRRRRRR.", "kRRGRRRR", "kRRRRRR.", "kRRRR...", "kRR.....", "k.......", "k.......", "kk......"],
    palette: { k: C.oakLight, R: "#B8323C", G: C.gold }
  },
  // Herald Pip (Tutorial Island · the Royal Joust), holding the Royal Scroll.
  herald: {
    rows: [
      "....bbbb.......",
      "...bbbbbb......",
      "...ksssk.......",
      "...ksksk.......",
      "...kssssk......",
      "....kssk.......",
      "...bbbbbbgggg..",
      "..bbBbbbsgggGG.",
      "..sbbbbb..ggg..",
      "..pppbbb.......",
      "..pppbbb.......",
      "..ppp.BB.......",
      "....B..B.......",
      "....k..k......."
    ],
    palette: { b: "#2B5DA8", B: "#1A3A6E", k: C.stoneEdge, s: "#F1C9A0", g: C.gold, G: C.goldDark, p: C.parchment }
  },
  // Sir Wobblesworth (Tutorial Island · the Dance Card scene): plumed helm, blue tunic, gold sash.
  wobblesworth: {
    rows: [
      "....rR....",
      "...rr.....",
      "..eeeee...",
      ".eEkkkEe..",
      ".eeeeeee..",
      "..eeeee...",
      ".bbbbbbbg.",
      "sbbBbbbgg.",
      ".bbbbbbb..",
      ".BBB.BBB..",
      ".kk...kk.."
    ],
    palette: { r: "#C0392B", R: "#7A2430", e: C.stoneLight, E: C.stone2, k: C.stoneEdge, b: "#2B5DA8", B: "#1A3A6E", g: C.gold, s: "#F1C9A0" }
  },
  // A turnip from the patch he ends in when the card doesn't bring him home.
  turnip: {
    rows: ["..yY.Yy..", "...yYy...", "..tttt...", ".tTtttt..", ".ttttTt..", "..tttt...", "...tt...."],
    palette: { y: "#6BBF59", Y: "#2F6B2A", t: "#E8E0F0", T: "#B07FD0" }
  },
  // Marigold, the Picky Dragon (Tutorial Island · Marigold's Queue), her eye on the richest chest, and a villager.
  marigold: {
    rows: ["..........RR.....", "R........RrrR....", "RR......RrrkrRRR.", "RrR.....RrrrrrrrR", "RrrR....RrrrRRRw.", ".RrrR..RrrrR.....", "..RrrRRrrrrR.....", "..RrrrrrrggR.....", "...RrrrrgggrR....", "....RrrgggggrR...", "....RrrgggggrR..R", "....RrrrgggrrRRrR", ".....RrrrrrrrrrR.", ".....RRr.RRr.RR..", ".....kk..kk......"],
    palette: { R: "#7A2430", r: "#C0392B", k: C.stoneEdge, w: C.text, g: C.gold }
  },
  marigoldEye: {
    rows: ["...kkkkk...", ".kkgggggkk.", "kgvggkgggGk", "kvgggkgggGk", "kgggggkgggk", ".kkGgkggkk.", "...kkkkk..."],
    palette: { k: C.stoneEdge, g: C.gold, G: C.goldDark, v: "#FFE7A3" }
  },
  villager: {
    rows: ["...OOOO...", "..OOOOOO..", "..ksssk...", "..ksksk...", "..kssssk..", "...kssk...", "..oooooo..", ".oooooooo.", ".sooooooGg", "..oooooGgg", "..OOOO..G.", "..O..O....", "..k..k...."],
    palette: { O: C.oak, o: C.oakLight, k: C.stoneEdge, s: "#F1C9A0", g: C.gold, G: C.goldDark }
  },
  // Grizzle the Numerology Goblin (Tutorial Island side boss): big ears, gold tooth, purple robe.
  goblin: {
    rows: [
      "y..........y",
      "yy.yyyyyy.yy",
      ".yyyyyyyyyy.",
      "..yykyykyy..",
      "..yyyyyyyy..",
      "...ywvwvy...",
      "....yyyy....",
      "..AAAAAAAA..",
      ".yAAAgAAAAy.",
      "..AAAAAAAA..",
      "..AA....AA..",
      "..kk....kk.."
    ],
    palette: { y: "#6BBF59", k: C.stoneEdge, w: C.text, v: "#FFE7A3", A: "#5A2E8A", g: C.gold }
  },
  // The Masquerade Ball: the Prize of Originality crown, over the guest the code returned.
  prizeCrown: {
    rows: [
      "g..g..g",
      "gg.g.gg",
      "ggggggg",
      "grgegrg",
      "GGGGGGG"
    ],
    palette: { g: C.gold, G: C.goldDark, r: C.ruby, e: C.emerald }
  },
  // Story intros (Forest of Patience): Old Bramblehorn, a 30×44 treant with an antler crown, scowling amber eyes,
  // a jagged mouth and root feet. Drawn into the story strip's scene at 1.5× (components/solve/story-strip.tsx).
  bramblehorn: {
    rows: [
      "....b........b.........b......",
      "...bb.......bb........bb......",
      "..bbb......bbb.......bbb......",
      "..b.bb....bb.bb.....bb.b......",
      ".....bb..bb...bb...bb.........",
      "......bbbb.....bbbbb..........",
      ".......TTTTTTTTTTTTT..........",
      "......TTTTTTTTTTTTTTT.........",
      ".....TTTTTTTTTTTTTTTTT........",
      ".....TTTTTTTTTTTTTTTTT........",
      "....TTTAAATTTTTTTAAATTT.......",
      "....TTAeeATTTTTTTAeeATT.......",
      "....TTTAAATTTTTTTAAATTT.......",
      "....TTTTTTTTTTTTTTTTTTT.......",
      "....TTTTTTTTkkkkTTTTTTT.......",
      "....TTTTTTkkkkkkkkTTTTT.......",
      "....TTTTTTkTkkkkTkTTTTT.......",
      ".....TTTTTTTTTTTTTTTTT........",
      ".....TTTTTTTTTTTTTTTTT........",
      "......TTTTTTTTTTTTTTT.........",
      "......TTTTTTTTTTTTTTT.........",
      "......TTTTTTTTTTTTTTT.........",
      "......TTTDTTTTTTTDTTT.........",
      "......TTTDTTTTTTTDTTT.........",
      "......TTTTTTTTTTTTTTT.........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTDTTTTTDTTT..........",
      ".......TTTDTTTTTDTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      ".......TTTTTTTTTTTTT..........",
      "......TTTTTTTTTTTTTTT.........",
      ".....TTTTT.TTTTT.TTTTT........",
      "....TTTT....TTT....TTTT.......",
      "...TTT......TTT......TTT......",
      "..TTT.......TTT.......TTT.....",
      ".TTT........TTT........TTT....",
      "TTT.........TTT.........TTT...",
      "TT..........TTT..........TT...",
      "T............T............T..."
    ],
    palette: { b: "#2E1E12", T: "#4A3220", D: "#2E1E12", A: "#2E1E12", e: "#E5B94C", k: "#120B06" }
  },
  // The ghost climber: the knight in a translucent blue palette (story intros demonstrate moves with it).
  ghostKnight: {
    rows: [
      ".....gg.....",
      "....gGg.....",
      "...iiiiii...",
      "..iIIhhIIi..",
      ".iIIhIIIIIi.",
      ".iIkkkkkkIi.",
      ".iIIIIIIIIi.",
      ".iIIkIIkIIi.",
      ".iIIIIIIIIi.",
      "..iIIIIIIi..",
      "...iiiiii...",
      "..rrRRRRrr.."
    ],
    palette: { i: "#5A7A99", I: "#A9D8FF", h: "#E6F4FF", k: "#1C2A3A", g: "#7FB0D8", G: "#CFE8FF", r: "#4B6A8A", R: "#7FB0D8" }
  },
  // One step of living wood (8×5): moss on top, lighter grain on the left face.
  woodStep: {
    rows: ["mmmmmmmm", "LLwwwwww", "LLwwwwww", "LLwwwwww", "LLwwwwww"],
    palette: { m: "#3FA862", L: "#7A5637", w: "#5C4028" }
  },
  // The summit flag (5×6): a stone pole with a red pennant.
  flag: {
    rows: ["prrrr", "prrrr", "prrr.", "p....", "p....", "p...."],
    palette: { p: "#3C3A47", r: "#B8323C" }
  }
} satisfies Record<string, Sprite>;

export type SpriteName = keyof typeof SPRITES;

/** Renders a sprite as crisp SVG rects; horizontal runs of one colour become one rect. */
export function PixelSprite({ name, scale = 4, title, className }: { name: SpriteName; scale?: number; title?: string; className?: string }) {
  const { rows, palette } = SPRITES[name] as Sprite;
  const width = Math.max(...rows.map((row) => row.length));
  const rects: React.ReactNode[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const key = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === key) end++;
      if (key !== "." && palette[key]) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={end - x} height={1} fill={palette[key]} />);
      x = end;
    }
  });
  const labelled = Boolean(title);
  return (
    <svg
      className={className}
      width={width * scale}
      height={rows.length * scale}
      viewBox={`0 0 ${width} ${rows.length}`}
      shapeRendering="crispEdges"
      role={labelled ? "img" : undefined}
      aria-label={title}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
    >
      {rects}
    </svg>
  );
}

/**
 * A sprite's rects for use inside a bigger SVG scene (story strips): placed at (x, y) in the scene's
 * units and scaled by `scale`. Rows are run-length merged like PixelSprite.
 */
export function spriteRects(name: SpriteName, x: number, y: number, scale = 1, opacity?: number): React.ReactNode[] {
  const { rows, palette } = SPRITES[name] as Sprite;
  const rects: React.ReactNode[] = [];
  rows.forEach((row, row_y) => {
    let col = 0;
    while (col < row.length) {
      const key = row[col];
      let end = col + 1;
      while (end < row.length && row[end] === key) end++;
      if (key !== "." && palette[key]) rects.push(<rect key={`${name}-${col}-${row_y}`} x={x + col * scale} y={y + row_y * scale} width={(end - col) * scale} height={scale} fill={palette[key]} opacity={opacity} />);
      col = end;
    }
  });
  return rects;
}

export const spriteSize = (name: SpriteName) => ({ width: Math.max(...(SPRITES[name] as Sprite).rows.map((row) => row.length)), height: (SPRITES[name] as Sprite).rows.length });

/**
 * Renders a char-grid sprite that isn't in SPRITES (e.g. Hashbury's generated town buildings). `grey` draws it in
 * warm greys (a locked building: state by colour, never by opacity). Chimney smoke rows go in their own group so
 * they can drift (`.hb-smoke`, still under prefers-reduced-motion).
 */
export function GridSprite({ grid, scale = 4, grey = false, className }: { grid: Grid; scale?: number; grey?: boolean; className?: string }) {
  const width = Math.max(...grid.rows.map((row) => row.length));
  const smoke = grid.smoke ?? 0;
  const rect = (r: { x: number; y: number; w: number; fill: string }, i: number, dy = 0) => <rect key={i} x={r.x} y={r.y + dy} width={r.w} height={1} fill={r.fill} />;
  return (
    <svg className={className} width={width * scale} height={grid.rows.length * scale} viewBox={`0 0 ${width} ${grid.rows.length}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {smoke ? <g className="hb-smoke">{gridRuns(grid, { grey, to: smoke }).map((r, i) => rect(r, i))}</g> : null}
      {gridRuns(grid, { grey, from: smoke }).map((r, i) => rect(r, i, smoke))}
    </svg>
  );
}
