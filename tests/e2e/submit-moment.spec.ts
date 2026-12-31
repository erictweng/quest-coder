import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/** Submit opens on the animation (Eric, 2026-10-06): rewards wait for its end + a hold; a fail replays where it failed. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const Q1 = forest.quests[0];

async function player(browser: Browser, opts: { reducedMotion?: "reduce" | "no-preference" } = {}): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({ baseURL: use.baseURL, viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, isMobile: use.isMobile, hasTouch: use.hasTouch, reducedMotion: opts.reducedMotion ?? "no-preference" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Sub${Date.now() % 100000}${Math.floor(Math.random() * 100)}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  await page.goto(`/?quest=${Q1.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  return page;
}

const log = (page: Page) => page.getByTestId("combat-log");

test("a passing Submit plays the animation first; the rewards come after it ends", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await player(browser);
  await page.getByLabel("Python solution editor").fill(Q1.solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(page.getByTestId("submit-moment")).toContainText("Watch your code run");
  await expect(log(page).getByTestId("replay-view")).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toBeVisible();
  // While it plays: no rewards yet.
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await expect(page.getByTestId("reward-toast")).toHaveCount(0);
  // It ends, holds a moment, then the clear is announced.
  await expect(page.getByTestId("submit-moment")).toContainText("Every test passed", { timeout: 60_000 });
  await expect(page.getByTestId("completion-floating-panel")).toContainText("+", { timeout: 5_000 });
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
  // The case list is one click away, and back. The panel sits over the combat log, so ✕ closes it first.
  await page.getByRole("button", { name: "View test cases" }).click();
  await expect(log(page).getByTestId("cases-panel")).toBeVisible();
  await page.getByTestId("completion-close").click();
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(log(page).getByTestId("replay-view")).toBeVisible();
});

test("Skip goes straight to the rewards", async ({ browser }) => {
  const page = await player(browser);
  await page.getByLabel("Python solution editor").fill(Q1.solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 2_000 });
  await expect(page.getByTestId("submit-moment")).toContainText("Every test passed");
});

test("reduced motion: the animation jumps to its last frame, then the rewards", async ({ browser }) => {
  const page = await player(browser, { reducedMotion: "reduce" });
  await page.getByLabel("Python solution editor").fill(Q1.solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(page.getByTestId("submit-moment")).toContainText("Every test passed", { timeout: 10_000 });
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 5_000 });
});

test("a failed Submit replays the case it failed on and says what went wrong", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await player(browser);
  // Right for month 4 and month 0, wrong later: the failed case is a hidden one.
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n):\n        if n == 4:\n            return 3\n        return 0");
  await page.getByRole("button", { name: "Submit all" }).click();
  const moment = page.getByTestId("submit-moment");
  await expect(moment).toContainText("Watch where it goes wrong");
  await expect(log(page).getByTestId("replay-view")).toContainText(/Hidden case \d+ of \d+ · failed/);
  await page.getByRole("button", { name: "View test cases" }).click();
  await page.getByRole("button", { name: "View Animation" }).click();
  // Skip isn't offered on a fail (no rewards wait); step to the end instead.
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
  await log(page).getByRole("button", { name: /Skip to end|End/ }).first().click();
  await expect(moment).toContainText(/✕ Hidden case \d+ of \d+ · failed\. Expected \d+, got \d+\./, { timeout: 10_000 });
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);

  // A runtime error on a hidden case: stops on that line, with the editor's error mark.
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n):\n        if n > 4:\n            return 1 // 0\n        return {4: 3, 0: 0}.get(n, 0)");
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(moment).toContainText("Watch where it goes wrong", { timeout: 15_000 });
  await log(page).getByRole("button", { name: /Skip to end|End/ }).first().click();
  await expect(moment).toContainText("ZeroDivisionError", { timeout: 10_000 });
  await expect(page.getByTestId("editor-error-line")).toBeVisible();

  // A syntax error never ran: no animation, the case list and the mark.
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n)\n        return 0");
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(log(page).getByTestId("cases-panel")).toBeVisible({ timeout: 15_000 });
  await expect(moment).toHaveCount(0);
});
