/**
 * Boss-cleared fireworks: three small pixel bursts high on the screen, then a few drifting motes; ~4.5 s, once.
 * Themed per region (lib/region-art.ts `fireworks`): forest = leaves + fireflies, vault = coins + gem sparks;
 * unknown regions get plain gold sparks. Pure and seeded (same frames every time) so it can be unit-tested;
 * components/fireworks.tsx draws the frames on a canvas and skips them entirely under reduced motion.
 */
export type FireworkTheme = "forest" | "vault" | "gold";
export const FIREWORKS_MS = 4_500;
const BURST_LIFE = 2.2;

type ThemeSpec = { colors: string[]; shape: "leaf" | "coin" | "spark"; mote: string; dark: string };
export const FIREWORK_THEMES: Record<FireworkTheme, ThemeSpec> = {
  forest: { colors: ["#5FD383", "#3E9B5A", "#A7E07A", "#F2C14E"], shape: "leaf", mote: "#F2C14E", dark: "#2F7A47" },
  vault: { colors: ["#F2C14E", "#C9962E", "#6FA8FF", "#C29BF0"], shape: "coin", mote: "#FFE6A0", dark: "#8C6420" },
  gold: { colors: ["#F2C14E", "#FFE6A0", "#C9962E", "#FFF6DD"], shape: "spark", mote: "#FFE6A0", dark: "#8C6420" }
};

/** One drawn pixel block. */
export type Pixel = { x: number; y: number; size: number; color: string; alpha: number };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

type Burst = { x: number; y: number; delay: number; parts: Array<{ angle: number; speed: number; color: number; spin: number }> };
function bursts(w: number, h: number): Burst[] {
  const r = rng(7);
  return [0, 0.55, 1.1].map((delay, i) => ({
    x: w * [0.18, 0.82, 0.3][i] + (r() - 0.5) * 40,
    y: h * [0.22, 0.2, 0.12][i] + (r() - 0.5) * 30,
    delay,
    parts: Array.from({ length: 22 }, (_, k) => ({ angle: (k / 22) * Math.PI * 2 + r() * 0.2, speed: 55 + r() * 35, color: Math.floor(r() * 4), spin: r() }))
  }));
}

function sprite(out: Pixel[], spec: ThemeSpec, x: number, y: number, s: number, color: string, spin: number, alpha: number) {
  const snap = (v: number) => Math.round(v / s) * s;
  const px = (dx: number, dy: number, c: string) => out.push({ x: snap(x) + dx, y: snap(y) + dy, size: s, color: c, alpha });
  if (spec.shape === "leaf") {
    const d = spin > 0.5 ? s : -s;
    px(0, 0, color); px(d, -s, color); px(-d, s, spec.dark);
  } else if (spec.shape === "coin") {
    if (color === "#6FA8FF" || color === "#C29BF0") { px(0, 0, color); px(0, -s, "#FFFFFF"); return; }
    px(0, 0, color); px(s, 0, color); px(0, s, spec.dark); px(s, s, color);
  } else {
    px(0, 0, color);
    if (spin > 0.6) px(0, -s, "#FFFFFF");
  }
}

/** Every pixel to draw at time `t` (seconds) on a `w`×`h` canvas. Empty once the show is over. */
export function fireworkFrame(t: number, w: number, h: number, theme: FireworkTheme): Pixel[] {
  const spec = FIREWORK_THEMES[theme] ?? FIREWORK_THEMES.gold;
  const out: Pixel[] = [];
  if (t < 0 || t * 1000 >= FIREWORKS_MS) return out;
  const s = Math.max(4, Math.round(w / 300));
  const scale = w / 1440;
  for (const b of bursts(w, h)) {
    const u = t - b.delay;
    if (u < 0 || u > BURST_LIFE) continue;
    const alpha = 0.85 * Math.max(0, 1 - u / BURST_LIFE);
    for (const p of b.parts) {
      const d = p.speed * (1 - Math.exp(-u * 2.6)) * scale * 1.8;
      sprite(out, spec, b.x + Math.cos(p.angle) * d, b.y + Math.sin(p.angle) * d + 22 * u * u * scale, s, spec.colors[p.color], p.spin, alpha);
    }
    if (u < 0.15) out.push({ x: Math.round(b.x / s) * s, y: Math.round(b.y / s) * s, size: s * 3, color: "#FFF6DD", alpha: 0.6 * (1 - u / 0.15) });
  }
  // Drifting motes (fireflies / glints) for a quiet tail, fading out at the end.
  const r = rng(11);
  const tail = Math.min(1, t / 1.2) * Math.max(0, Math.min(1, (FIREWORKS_MS / 1000 - t) / 0.8));
  for (let i = 0; i < 14; i += 1) {
    const x0 = r() * w, y0 = h * (0.15 + r() * 0.6), phase = r() * 6;
    const twinkle = 0.5 + 0.5 * Math.sin(t * 3 + phase);
    const alpha = tail * 0.55 * twinkle;
    if (alpha > 0.02) out.push({ x: Math.round((x0 + Math.sin(t * 0.6 + phase) * 18) / s) * s, y: Math.round((y0 - t * 6) / s) * s, size: s, color: spec.mote, alpha });
  }
  return out;
}
