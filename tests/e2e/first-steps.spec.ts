import { expect, skipIntroAndStory } from "./fixtures";
// The real first-login choice is part of this journey, so this spec doesn't use the fixtures' `test` (it skips it).
import { test } from "@playwright/test";

test("a new player's first steps: Continue stays on the island, an unfinished line is not an error, results come into view", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`First Steps ${page.viewportSize()?.width}`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByTestId("start-choice").getByRole("button", { name: /Tutorial Island/ }).click();
  await expect(page).toHaveURL(/\/campaigns\/tutorial-island-picky-dragon/);

  // The next visit: nothing was opened yet, so Continue has only the choice to go by.
  await page.goto("/");
  await expect(page.getByText("Up next · The Picky Dragon")).toBeVisible();
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page).toHaveURL(/\/quest\/dragon-chests-wanted/);
  await skipIntroAndStory(page);
  await skipIntroAndStory(page); // the island arrival plays before the quest's own story

  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("your-turn")).toBeInViewport({ timeout: 30_000 });
  await expect(page.getByTestId("your-turn")).toContainText("Replace the ✏️ line");
  await expect(page.getByTestId("result-summary")).toHaveCount(0);
  await expect(page.getByTestId("cases-panel")).toHaveCount(0);

  await page.getByLabel("Python solution editor").fill("def chests_wanted() -> int:\n    return None\n");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("result-summary")).toBeInViewport({ timeout: 30_000 });
  await expect(page.getByTestId("case-row").first()).toContainText("got None");
});
