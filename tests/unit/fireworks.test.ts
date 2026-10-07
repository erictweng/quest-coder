import assert from "node:assert/strict";
import { test } from "node:test";
import { FIREWORK_THEMES, FIREWORKS_MS, fireworkFrame } from "../../lib/fireworks.ts";
import { regionArt } from "../../lib/region-art.ts";

test("fireworks are themed per region and draw only theme colours (plus white glints / the flash)", () => {
  assert.equal(regionArt("forest-of-patience-climbing-stairs").fireworks, "forest");
  assert.equal(regionArt("spun-vault-binary-search").fireworks, "vault");
  for (const theme of ["forest", "vault", "gold"] as const) {
    const spec = FIREWORK_THEMES[theme];
    const allowed = new Set([...spec.colors, spec.mote, spec.dark, "#FFFFFF", "#FFF6DD"]);
    const frame = fireworkFrame(0.9, 1440, 900, theme);
    assert.ok(frame.length > 40, `${theme}: bursts visible at 0.9 s`);
    assert.ok(frame.every((p) => allowed.has(p.color)), `${theme}: only its own colours`);
  }
});

test("subtle: high on the screen, never fully opaque, same frames every time, over after the show", () => {
  const a = fireworkFrame(1.2, 1440, 900, "forest");
  assert.deepEqual(a, fireworkFrame(1.2, 1440, 900, "forest"), "seeded");
  const bursts = fireworkFrame(0.6, 1440, 900, "vault").filter((p) => p.alpha > 0.5);
  assert.ok(bursts.every((p) => p.y < 900 * 0.55), "bursts stay in the top half, around the card, not over the middle of it");
  assert.ok(a.every((p) => p.alpha <= 0.85));
  assert.deepEqual(fireworkFrame(FIREWORKS_MS / 1000, 1440, 900, "forest"), []);
  assert.deepEqual(fireworkFrame(-1, 1440, 900, "forest"), []);
});
