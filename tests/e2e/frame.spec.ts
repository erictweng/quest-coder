import { expect, test, type Page } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/** F1 frame: one top bar on every screen, a slim solve header, the phone tab bar, Log out in Profile › Settings. */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

test("the top bar takes you everywhere, and Co-op opens the map with your friends book", async ({ page }) => {
  await signIn(page, "Frame Ranger");
  const main = page.getByRole("navigation", { name: isPhone(page) ? "Main (phone)" : "Main", exact: true });
  await expect(main).toBeVisible();

  await main.getByRole("button", { name: "Campaigns" }).click();
  await expect(main.getByRole("button", { name: "Campaigns" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: /Forest of Patience/ }).first()).toBeVisible();

  await main.getByRole("button", { name: "Quests" }).click();
  await expect(main.getByRole("button", { name: "Quests" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Quest 1: Pip's Nests").first()).toBeVisible();

  const coop = main.getByRole("button", { name: /Co-op/ });
  await expect(coop).not.toContainText("Soon");
  await coop.click();
  await expect(page.getByTestId("friends-book")).toBeVisible();
  await page.keyboard.press("Escape");

  // The brand mark is the way home.
  await page.getByRole("button", { name: "Quest Coder home" }).click();
  await expect(page.getByRole("region", { name: "Town hub" })).toBeVisible();
});

test("Continue opens your current quest, and the solve screen keeps a slim header", async ({ page }) => {
  await signIn(page, "Continue Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const hud = page.getByTestId("solve-hud");
  await expect(hud).toContainText("Quest 1: Pip's Nests");
  // No main nav or tab bar while solving; the brand and the avatar stay.
  await expect(page.getByRole("navigation", { name: "Main", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("tab-bar")).toHaveCount(0);
  await expect(hud.getByRole("button", { name: "Quest Coder home" })).toBeVisible();
  await hud.getByRole("button", { name: "Your profile" }).click();
  await expect(page.getByTestId("profile-settings")).toBeVisible();
});

test("Log out lives in Profile › Settings", async ({ page }) => {
  await signIn(page, "Settings Ranger");
  await expect(page.getByTestId("top-bar").getByRole("button", { name: "Log out" })).toHaveCount(0);
  await page.getByRole("button", { name: "Your profile" }).click();
  const settings = page.getByTestId("profile-settings");
  await expect(settings).toContainText("Settings Ranger");
  await settings.getByRole("button", { name: "Log out" }).click();
  // Logging out returns you to the town as a guest.
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Town hub" })).toBeVisible();
});

test("phones get a slim header and a bottom tab bar that doesn't cover the page", async ({ page }) => {
  test.skip(!isPhone(page), "phone layout only");
  await signIn(page, "Phone Ranger");
  const tabs = page.getByTestId("tab-bar");
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page");
  // The desktop nav is hidden; Continue and the avatar stay in the header.
  await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue Last Quest" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Your profile" })).toBeVisible();
  // The last thing on the page can scroll clear of the tab bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const pageBottom = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll(".mq-page > :not(.mq-topbar-wrap)")];
    return Math.max(...blocks.map((el) => el.getBoundingClientRect().bottom));
  });
  const tabTop = (await tabs.boundingBox())!.y;
  expect(pageBottom).toBeLessThanOrEqual(tabTop);
});
