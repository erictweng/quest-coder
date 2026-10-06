import { expect, test, type Page } from "@playwright/test";

/** F2 home: the world map hangs from the top bar and rolls up over the quest bulletin as the page scrolls. */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const worldTransform = (page: Page) => page.getByTestId("map-world").evaluate((el) => (el as HTMLElement).style.transform);
const sheetTop = (page: Page) => page.locator(".mq-hm-sheet").evaluate((el) => el.getBoundingClientRect().top);

test("the map hangs right under the top bar and can be dragged, zoomed and moved with keys", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Map Ranger");
  const map = page.getByRole("region", { name: "World map" });
  await expect(map).toBeVisible();
  // No gap between the top bar and the map sheet.
  // (The bar's bottom oak rail sits behind the paper roll, so measure from the top of that rail.)
  const barBottom = await page.locator(".mq-topbar-wrap").evaluate((el) => el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el.querySelector(".mq-topbar")!).borderBottomWidth));
  expect(Math.abs((await sheetTop(page)) - barBottom)).toBeLessThanOrEqual(6);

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

test("the player badge opens the public player card", async ({ page }) => {
  await signIn(page, "Card Ranger");
  const toggle = page.getByRole("button", { name: /Player card/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const card = page.locator("#player-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Public player card");
  await expect(card).toContainText("0 XP total");
  await card.getByRole("button", { name: "Open my profile →" }).click();
  await expect(page.getByTestId("profile-settings")).toBeVisible();
});

test("quest pins open the questline card, which starts the quest", async ({ page }) => {
  await signIn(page, "Pin Ranger");
  await page.getByRole("button", { name: "Quest 1: The last jump: available" }).click();
  const card = page.getByTestId("map-card");
  await expect(card).toContainText("Quest 1: The last jump");
  await expect(card).toContainText("Locked"); // later stops say so in words
  await card.getByRole("button", { name: "Start quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
});

test("scrolling rolls the map up into the top bar and uncovers the bulletin; scrolling back unrolls it", async ({ page }) => {
  await signIn(page, "Roll Ranger");
  const bulletinTitle = page.getByRole("heading", { name: "Quest Bulletin" });
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
  const mapHeight = await page.locator(".mq-hm-map").evaluate((el) => el.getBoundingClientRect().height);
  const top0 = await sheetTop(page);

  // Half way: the sheet has moved up by the scroll amount, the map is still partly visible.
  await page.evaluate((h) => window.scrollTo(0, h / 2), mapHeight);
  await expect.poll(() => sheetTop(page)).toBeLessThan(top0 - mapHeight / 2 + 4);
  await expect(page.locator(".mq-hm-sheet")).toBeVisible();

  // All the way: the map is wound away and the bulletin is uncovered. Scrolling back up unrolls it.
  // (Measured at scroll time: the top bar can still change height right after signing in.)
  await page.evaluate(() => window.scrollTo(0, (document.querySelector(".mq-hm-map") as HTMLElement).offsetHeight + 20));
  await expect(page.locator(".mq-hm-sheet")).toBeHidden();
  await expect(bulletinTitle).toBeInViewport();
  await expect(page.getByRole("button", { name: "Unroll map" })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".mq-hm-sheet")).toBeVisible();
});

test("keyboard users can skip past the map to the bulletin", async ({ page }) => {
  await signIn(page, "Skip Ranger");
  const skip = page.getByRole("link", { name: "Skip to Quest Bulletin" });
  await skip.press("Enter");
  await expect(page.getByRole("heading", { name: "Quest Bulletin" })).toBeFocused();
  await expect(page.locator(".mq-hm-sheet")).toBeHidden();
});

test("on phones the Quest Board button rolls the map away", async ({ page }) => {
  test.skip(!isPhone(page), "phone layout only");
  await signIn(page, "Phone Map Ranger");
  await page.getByRole("button", { name: "Quest Board" }).click();
  await expect(page.locator(".mq-hm-sheet")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Quest Bulletin" })).toBeInViewport();
});
