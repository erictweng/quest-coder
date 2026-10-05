import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Keeps the medieval theme from drifting back to the old cyberpunk palette and names.
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(tsx?|css)$/.test(name) ? [path] : [];
});
const sources = ["app", "components", "lib"].flatMap(files);
const read = (path: string) => readFileSync(path, "utf8");

const STOCK_PALETTE = /\b(?:cyan|slate|gray|zinc|neutral|purple|violet|fuchsia|pink|rose|red|sky|blue|indigo|teal|lime|green|yellow|amber|orange)-\d{2,3}\b/;
const CYBERPUNK = /\b(?:cyber[a-z-]*|neon[a-z-]*|maze-[a-z-]+|pac-yellow|ghost-(?:pink|red)|terminal-(?:green|card)|power-blue)\b|--qc-/;
const MEDIEVAL = /\b(?:stone|gold|brass|ember|emerald|ruby|amethyst|sapphire)-(\d{2,3})\b/g;

test("no stock Tailwind palette names or cyberpunk names in the app", () => {
  const offenders = sources.flatMap((path) => read(path).split("\n").map((line, index) => ({ path, line: index + 1, text: line }))
    .filter(({ text }) => STOCK_PALETTE.test(text) || CYBERPUNK.test(text)))
    // The theme comment names the palettes it replaced.
    .filter(({ path, text }) => !(path.endsWith("globals.css") && text.trim().startsWith("*")));
  assert.deepEqual(offenders.map(({ path, line, text }) => `${path}:${line}: ${text.trim().slice(0, 100)}`), []);
});

test("every medieval colour class has a shade defined in the theme", () => {
  const theme = new Set([...read("app/globals.css").matchAll(/--color-([a-z]+-\d+):/g)].map((match) => match[1]));
  const missing = new Set<string>();
  for (const path of sources.filter((path) => /\.tsx?$/.test(path))) {
    for (const match of read(path).matchAll(MEDIEVAL)) if (!theme.has(match[0])) missing.add(`${match[0]} (${path})`);
  }
  assert.deepEqual([...missing], []);
});
