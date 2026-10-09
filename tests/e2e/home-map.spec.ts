import { expect, openMap, test, type Page } from "./fixtures";

/** Home: the world map is pulled down from the top bar over the quest bulletin (pull gestures: home-pull-map.spec.ts). */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

const worldTransform = (page: Page) => page.getByTestId("map-world").evaluate((el) => (el as HTMLElement).style.transform);
const sheetTop = (page: Page) => page.locator(".mq-hm-sheet").evaluate((el) => el.getBoundingClientRect().top);

test("the map hangs right under the top bar and can be dragged, zoomed and moved with keys", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Map Ranger");
  await openMap(page);
  const map = page.getByRole("region", { name: "World map" });
  await expect(map).toBeVisible();
  // No gap between the top bar and the map sheet.
  // (The bar's bottom oak rail sits behind the paper roll, so measure from the top of that rail.)
  const barBottom = await page.locator(".mq-topbar-wrap").evaluate((el) => el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el.querySelector(".mq-topbar")!).borderBottomWidth));
  expect(Math.abs((await sheetTop(page)) - barBottom)).toBeLessThanOrEqual(6);

  // The world was widened 1,120 px west for Hashbury (3760 × 1600).
  await expect(page.getByTestId("map-world")).toHaveCSS("width", "3760px");

  const start = await worldTransform(page);
  const box = (await page.getByRole("application", { name: /^Map\./ }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 150, box.y + box.height * 0.6 - 80, { steps: 6 });
  await page.mouse.up();
  const dragged = await worldTransform(page);
  expect(dragged).not.toBe(start);

  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => worldTransform(page)).toMatch(/scale\(1\.2|scale\(0\.77/);

  await page.getByRole("application", { name: /^Map\./ }).focus();
  const beforeKey = await worldTransform(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => worldTransform(page)).not.toBe(beforeKey);

  await page.getByRole("button", { name: "Centre on me" }).click();
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
});

test("the crew box menu holds the account rows and the public player card", async ({ page }) => {
  await signIn(page, "Card Ranger");
  const toggle = page.getByRole("button", { name: "Account menu" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const menu = page.getByTestId("crew-menu");
  await expect(menu.getByRole("button", { name: "Log out" })).toBeVisible();
  const cardToggle = menu.getByRole("button", { name: "Player card" });
  await expect(cardToggle).toHaveAttribute("aria-expanded", "false");
  await cardToggle.click();
  const card = page.getByTestId("character-sheet");
  await expect(card).toContainText("Public player card");
  await expect(card).toContainText("0 XP total");
  // Esc closes the menu and hands focus back to the toggle; the box keeps its height.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await menu.waitFor({ state: "detached" });
  await toggle.click();
  await menu.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByTestId("profile-settings")).toBeVisible();
});

test("quest pins open the questline card, which starts the quest", async ({ page }) => {
  await signIn(page, "Pin Ranger");
  await openMap(page);
  await page.getByRole("button", { name: "Quest 1: Pip's Nests: available" }).click();
  const card = page.getByTestId("map-card");
  await expect(card).toContainText("Quest 1: Pip's Nests");
  await expect(card).toContainText("Locked"); // later stops say so in words
  await card.getByRole("button", { name: "Start quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
});

test("keyboard users can skip past the map to the bulletin", async ({ page }) => {
  await signIn(page, "Skip Ranger");
  await openMap(page);
  const skip = page.getByRole("link", { name: "Skip to Quest Bulletin" });
  await skip.press("Enter");
  await expect(page.getByRole("heading", { name: "Quest Bulletin" })).toBeFocused();
  await expect(page.getByTestId("map-pull")).toHaveAttribute("aria-expanded", "false");
});
