import { expect, type Page, postRun, test } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/** F4: the private profile, the public card, and the streak + training calendar recorded by the server. */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

test("a Submit counts as training today: streak, calendar and submissions update", async ({ page }) => {
  await signIn(page, "Streak Ranger");
  await page.getByRole("button", { name: "Your profile" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  const stats = page.getByRole("list", { name: "Stats" });
  await expect(stats).toContainText("0 days");
  await expect(page.getByTestId("submissions")).toContainText("No submissions yet.");

  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n):\n        return 1\n");
  const run = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST");
  // Only Submit counts (Run basic runs in the browser, where the server can't verify it). A failed Submit still counts.
  await page.getByRole("button", { name: "Submit all" }).click();
  const body = (await run).request().postDataJSON();
  expect(body.mode).toBe("submit");
  expect(body.localDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByTestId("solve-hud")).toBeVisible();

  // The server saved the day.
  const saved = (await (await page.request.get("/api/progress")).json()).progress;
  expect(saved.activeDays[body.localDate]).toBe(1);

  await page.getByRole("button", { name: "Your profile" }).click();
  await expect(stats).toContainText("1 day");
  await expect(stats).toContainText("Best: 1 day");
  await expect(page.getByTestId("training-calendar")).toContainText("1 active day");
  await expect(page.getByTestId("training-calendar").getByRole("img")).toHaveAttribute("aria-label", /Current streak 1 days/);
  const subs = page.getByTestId("submissions");
  await expect(subs.getByRole("row", { name: /Quest 1: Pip's Nests/ })).toBeVisible();
  await subs.getByRole("button", { name: "Open Quest 1: Pip's Nests" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
});

test("the run API ignores a far-off local date", async ({ page }) => {
  await signIn(page, "Clock Ranger");
  const response = await postRun(page.request, { data: { source: "class Solution:\n    def fib(self, n):\n        return 1\n", packSlug: "forest-of-patience-climbing-stairs", challengeId: "patience-pip-nests", mode: "submit", localDate: "1999-01-01" } });
  expect(response.status()).toBe(200);
  const days = (await response.json()).progress.activeDays;
  expect(Object.keys(days)).toHaveLength(1);
  expect(days["1999-01-01"]).toBeUndefined();
});

test("the public card shows only public stats and closes with Escape", async ({ page }) => {
  await signIn(page, "Public Ranger");
  await page.getByRole("button", { name: "Your profile" }).click();
  const open = page.getByRole("button", { name: "See my public card" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Public Ranger" });
  await expect(dialog).toContainText("This is what other players see.");
  await expect(dialog).toContainText("Public player card");
  await expect(dialog).not.toContainText("Submissions");
  await expect(dialog).not.toContainText("Streak");
  await expect(dialog.getByRole("button", { name: "Close public card" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

test("settings: the Q shortcut switch is remembered", async ({ page }) => {
  await signIn(page, "Switch Ranger");
  await page.getByRole("button", { name: "Your profile" }).click();
  const settings = page.getByTestId("profile-settings");
  const toggle = settings.getByRole("checkbox", { name: /Q to open the Quest Notebook/ });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(settings).toContainText("Off");
  await page.reload();
  await page.getByRole("button", { name: "Your profile" }).click();
  await expect(page.getByTestId("profile-settings").getByRole("checkbox", { name: /Q to open the Quest Notebook/ })).not.toBeChecked();
});
