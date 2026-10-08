import AxeBuilder from "@axe-core/playwright";
import { expect, openMap, test, type Page } from "./fixtures";

/**
 * Home, bulletin first (Eric's decisions): the Quest Bulletin is the page; the world map is wound up under the top
 * bar with a 40 px torn strip hanging out. Only the brass tab opens it (click, Enter/Space; no dragging): it drops
 * open with gravity. Esc or the tab winds it away; page scrolling never changes its state. Map controls
 * only show while it's open. The courier loading screen plays on full page loads only.
 */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  await expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
}
const pull = (page: Page) => page.getByTestId("map-pull");
const sheetBottom = (page: Page) => page.locator(".mq-hm-map").evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
const rollBottom = (page: Page) => page.locator(".mq-hm-roll").evaluate((el) => Math.round(el.getBoundingClientRect().bottom));

async function dragTab(page: Page, dy: number) {
  const box = (await pull(page).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + 8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + dy, { steps: 12 });
  await page.mouse.up();
}

test("Home opens on the bulletin with a strip of map hanging under the bar; map controls stay hidden", async ({ page }) => {
  await signIn(page, "Strip Ranger");
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
  await expect(pull(page)).toHaveAccessibleName("Pull down the world map");
  // 40 px of paper below the roll.
  expect((await sheetBottom(page)) - (await rollBottom(page))).toBe(40);
  await expect(page.getByRole("heading", { name: "Quest Bulletin" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Zoom in" })).toHaveCount(0); // inert while wound up
  await expect(page.getByTestId("friends-toggle")).toBeHidden();
  // The strip shows the land around you: your marker is inside the strip.
  const strip = await page.locator(".mq-hm-player").evaluate((el) => el.getBoundingClientRect().bottom);
  expect(strip).toBeGreaterThan(await rollBottom(page));
  expect(strip).toBeLessThanOrEqual((await sheetBottom(page)) + 12);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
});

test("dragging the strip doesn't move the map: only the tab opens it; Esc winds it away", async ({ page }) => {
  await signIn(page, "Pull Ranger");
  const closed = await sheetBottom(page);
  // A long drag on the strip (beside the tab) and on the tab itself: the map stays wound up.
  const strip = (await page.locator(".mq-hm-map").boundingBox())!;
  const x = strip.x + 80, y = strip.y + strip.height - 20;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 360, { steps: 12 });
  await page.mouse.up();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
  expect(await sheetBottom(page)).toBe(closed);
  await dragTab(page, 360);
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
  expect(await sheetBottom(page)).toBe(closed);

  await pull(page).click();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".mq-home.is-open")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await expect(page.getByTestId("friends-toggle")).toBeVisible();
  await expect(pull(page)).toHaveAccessibleName("Roll up the world map");

  await page.keyboard.press("Escape");
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => sheetBottom(page)).toBe(closed);
});

test("the tab is a button: click, Enter and Space toggle it; scrolling the page leaves the map open", async ({ page }) => {
  await signIn(page, "Tab Ranger");
  await pull(page).click();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "true");
  await pull(page).click();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
  await pull(page).focus();
  await page.keyboard.press("Enter");
  await expect(pull(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Space");
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");

  await openMap(page);
  await page.evaluate(() => window.scrollBy(0, 120));
  await expect(pull(page)).toHaveAttribute("aria-expanded", "true");
  await pull(page).click();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "false");
});

test("reduced motion: the map opens and closes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Still Ranger");
  await pull(page).click();
  await expect(pull(page)).toHaveAttribute("aria-expanded", "true");
  const open = await sheetBottom(page);
  await page.waitForTimeout(100);
  expect(await sheetBottom(page)).toBe(open);
});

test("the courier runs on a full page load only, not when coming back to Home inside the app", async ({ page }) => {
  await signIn(page, "Courier Ranger");
  await page.reload();
  await expect(page.getByTestId("home-loader")).toHaveCount(1);
  await expect(page.getByTestId("home-loader")).toContainText("Loading the map");
  await expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
  // Inside the app: Quests → Home again shows Home straight away.
  await page.getByRole("button", { name: "Quests", exact: true }).filter({ visible: true }).first().click();
  await expect(page.locator(".mq-home")).toHaveCount(0);
  await page.getByRole("button", { name: /Quest Coder home|Home/ }).filter({ visible: true }).first().click();
  await expect(page.getByTestId("map-pull")).toBeVisible();
  await expect(page.getByTestId("home-loader")).toHaveCount(0);
});

test("reduced motion: the courier stands still with 'Loading…'", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Still Courier");
  await page.reload();
  await expect(page.getByTestId("home-loader")).toContainText("Loading…");
  await expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
});
