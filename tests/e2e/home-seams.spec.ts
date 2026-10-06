import { expect, test, type Page } from "@playwright/test";

/** Home seams: the top bar, paper roll, map and bulletin are one oak-framed object that moves as one. */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

type Box = { l: number; r: number; t: number; b: number };
type Geo = { y: number; rollDistance: number; bar: Box; roll: Box; sheet: Box; board: Box; rollInner: Box };

/** Scrolls to each position and reads the layers' boxes in the same frame (inside the page, so nothing moves in between). */
const measure = (page: Page, fractions: number[]) =>
  page.evaluate(async (fs) => {
    const box = (el: Element): Box => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
    const inner = (el: Element): Box => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return { l: r.left + parseFloat(cs.borderLeftWidth), r: r.right - parseFloat(cs.borderRightWidth), t: r.top, b: r.bottom };
    };
    const q = (s: string) => document.querySelector(s)!;
    const mapH = (q(".mq-hm-map") as HTMLElement).offsetHeight;
    const out: Geo[] = [];
    for (const f of fs) {
      window.scrollTo(0, Math.round(f * mapH));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push({ y: window.scrollY, rollDistance: mapH + 14, bar: box(q(".mq-topbar")), roll: box(q(".mq-hm-roll")), sheet: box(q(".mq-hm-sheet")), board: box(q(".mq-hm-board")), rollInner: inner(q(".mq-hm-roll")) });
    }
    return out;
  }, fractions);

test("the bulletin stays attached to the roll the whole way: no gap and no jump when the roll finishes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Seam Warden");
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
  const fractions = Array.from({ length: 61 }, (_, i) => i * 0.025); // 0 → 150% of the map height
  const rows = await measure(page, fractions);
  let prevTop: number | null = null;
  let prevY = 0;
  for (const row of rows) {
    // Until the map is wound away the board hangs right under the roll; after that it scrolls up under the roll 1:1.
    const scrolledPast = Math.max(0, row.y - row.rollDistance);
    // Phones scroll in fractional pixels, so allow the board to tuck up to 2px under the roll, but never show a gap.
    const off = row.board.t - (row.roll.b - scrolledPast);
    expect(off, `gap between roll and board at scroll ${row.y}`).toBeLessThanOrEqual(1);
    expect(off, `board too far under the roll at scroll ${row.y}`).toBeGreaterThanOrEqual(-2);
    if (prevTop !== null) {
      // While the roll winds up the board creeps down by at most its thickening; after that it scrolls 1:1.
      const moved = row.board.t - prevTop;
      const scrolled = row.y - prevY;
      expect(moved, `board jumped at scroll ${row.y}`).toBeLessThanOrEqual(19);
      expect(moved, `board jumped at scroll ${row.y}`).toBeGreaterThanOrEqual(-scrolled - 1);
    }
    prevTop = row.board.t;
    prevY = row.y;
  }
});

test("the top bar, roll, map and bulletin share one frame edge", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Frame Warden");
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
  for (const row of await measure(page, [0, 0.5])) {
    // Outer edges of the oak frame line up from top to bottom.
    for (const part of [row.roll, row.board]) {
      expect(Math.abs(part.l - row.bar.l)).toBeLessThanOrEqual(1);
      expect(Math.abs(part.r - row.bar.r)).toBeLessThanOrEqual(1);
    }
    // The map hangs inside the posts, exactly as wide as the roll's inside.
    expect(Math.abs(row.sheet.l - row.rollInner.l)).toBeLessThanOrEqual(1);
    expect(Math.abs(row.sheet.r - row.rollInner.r)).toBeLessThanOrEqual(1);
  }
  // On Home the paper roll covers the top bar's bottom oak rail completely (no oak strip peeking under the roll).
  await page.evaluate(() => window.scrollTo(0, 0));
  const cover = await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bar = document.querySelector(".mq-topbar")!; const b = bar.getBoundingClientRect();
    const rail = parseFloat(getComputedStyle(bar).borderBottomWidth);
    const roll = document.querySelector(".mq-hm-roll")!.getBoundingClientRect();
    return { railTop: b.bottom - rail, railBottom: b.bottom, rollTop: roll.top, rollBottom: roll.bottom };
  });
  expect(cover.rollTop).toBeLessThanOrEqual(cover.railTop + 0.5);
  expect(cover.rollBottom).toBeGreaterThanOrEqual(cover.railBottom - 0.5);
  // The brass caps sit inside the frame.
  const caps = await page.locator(".mq-hm-roll__cap").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right }; }));
  const bar = await page.locator(".mq-topbar").evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right }; });
  for (const cap of caps) {
    expect(cap.l).toBeGreaterThanOrEqual(bar.l);
    expect(cap.r).toBeLessThanOrEqual(bar.r);
  }
});

test("at the end of the page the frame closes with a gap below it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Floor Warden");
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
  // Scroll to the very end (the page length can settle once after the board is measured, so keep going until it holds).
  const gap = () => page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const tabBar = document.querySelector(".mq-tabbar") as HTMLElement | null;
    const floor = tabBar && getComputedStyle(tabBar).display !== "none" ? tabBar.getBoundingClientRect().top : innerHeight;
    const above = parseFloat(getComputedStyle(document.querySelector(".mq-topbar-wrap")!).paddingTop);
    const below = floor - document.querySelector(".mq-hm-board")!.getBoundingClientRect().bottom;
    return Math.abs(Math.round(below - above));
  });
  await expect.poll(gap, { message: "gap under the frame matches the gap above the top bar" }).toBeLessThanOrEqual(1);
});

test("the oak-framed top bar keeps the same size on every page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Frame Keeper");
  const bar = () => page.locator(".mq-topbar").evaluate((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { h: Math.round(r.height), w: Math.round(r.width), top: cs.borderTopWidth, side: cs.borderLeftWidth, bottom: cs.borderBottomWidth }; });
  const home = await bar();
  expect(home.top).not.toBe("0px");
  // A closed box: the same oak on all four sides.
  expect(home.side).toBe(home.top);
  expect(home.bottom).toBe(home.top);
  for (const name of ["Campaigns", "Quests", "Your profile"]) {
    const button = page.getByRole("button", { name, exact: true }).first();
    if (!(await button.isVisible())) continue; // phones reach some pages from the tab bar only
    await button.click();
    await expect.poll(bar, { message: `top bar on ${name}` }).toEqual(home);
  }
});

test("on Home every layer is pinned to the window, so overscroll bounce can't pull the top bar away from the roll", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Bounce Warden");
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
  const pinned = () => page.evaluate(() => ({
    bar: getComputedStyle(document.querySelector(".mq-topbar-wrap")!).position,
    roll: getComputedStyle(document.querySelector(".mq-hm-roll")!).position,
    sheet: getComputedStyle(document.querySelector(".mq-hm-sheet")!).position,
    bulletin: getComputedStyle(document.querySelector(".mq-hm-bulletin")!).position,
    bounce: getComputedStyle(document.documentElement).overscrollBehaviorY,
  }));
  expect(await pinned()).toEqual({ bar: "fixed", roll: "fixed", sheet: "fixed", bulletin: "fixed", bounce: "none" });
  // The bar stays at the top of the window at the very top and the very bottom of the page.
  for (const y of [0, 1e6]) {
    const top = await page.evaluate(async (to) => {
      window.scrollTo(0, to);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return document.querySelector(".mq-topbar-wrap")!.getBoundingClientRect().top;
    }, y);
    expect(top).toBe(0);
  }
  // Other pages keep the normal sticky bar and the normal scroll bounce.
  await page.getByRole("button", { name: "Quests", exact: true }).filter({ visible: true }).first().click();
  await expect(page.locator(".mq-home")).toHaveCount(0);
  const other = await page.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".mq-topbar-wrap")!).position, bounce: getComputedStyle(document.documentElement).overscrollBehaviorY }));
  expect(other).toEqual({ bar: "sticky", bounce: "auto" });
});
