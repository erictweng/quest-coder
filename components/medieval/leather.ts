/**
 * Code-drawn pixel leather (no image files): a small seeded-noise tile that the CSS scales up with
 * `image-rendering: pixelated`, so every grain pixel is a chunky 4×4 block. Swap the palette or seed
 * to re-skin it.
 */
import { MEDIEVAL } from "./tokens";

const PALETTES = {
  mid: [MEDIEVAL.leather, "#653A1C", "#6F4220", "#4E2B14", MEDIEVAL.leatherLight],
  dark: [MEDIEVAL.leatherDark, "#331B0C", "#3B200F", "#24130A", "#452612"]
} as const;

const cache = new Map<string, string>();

export function leatherTile(tone: keyof typeof PALETTES = "mid", seed = 1337): string {
  const key = `${tone}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (typeof document === "undefined") return "";
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const palette = PALETTES[tone];
  let state = seed;
  const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = random();
      context.fillStyle = r < 0.55 ? palette[0] : r < 0.8 ? palette[1] : r < 0.92 ? palette[2] : r < 0.97 ? palette[3] : palette[4];
      context.fillRect(x, y, 1, 1);
    }
  }
  context.fillStyle = palette[4];
  for (let i = 0; i < 10; i += 1) context.fillRect(Math.floor(random() * size), Math.floor(random() * size), 2, 1); // worn highlights
  context.fillStyle = palette[3];
  for (let i = 0; i < 14; i += 1) context.fillRect(Math.floor(random() * size), Math.floor(random() * size), 2 + Math.floor(random() * 3), 1); // creases
  const url = canvas.toDataURL();
  cache.set(key, url);
  return url;
}
