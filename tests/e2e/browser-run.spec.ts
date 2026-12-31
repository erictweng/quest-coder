import { expect, type Page, postRun, test } from "./fixtures";
import { readFileSync } from "node:fs";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/** B1: Run basic runs in the browser (Pyodide); Submit stays on the runner and alone counts toward the streak. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const firstQuest = forest.quests[0];

async function openFirstQuest(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
}

function countRunRequests(page: Page) {
  const modes: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/run") && request.method() === "POST") modes.push(request.postDataJSON().mode);
  });
  return modes;
}

test("Run basic grades in the browser: results and the replay without calling the server", async ({ page }) => {
  test.setTimeout(120_000);
  const modes = countRunRequests(page);
  await openFirstQuest(page, "Dummy Trainer");
  await page.getByLabel("Python solution editor").fill(firstQuest.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("case-row")).toHaveCount(firstQuest.tests.run.length);
  await expect(page.getByTestId("case-row").filter({ hasText: /pass/i })).toHaveCount(firstQuest.tests.run.length);
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(page.getByTestId("editor-replay-status")).toBeVisible();

  // A wrong answer comes back from the browser too.
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n):\n        return 0\n");
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").filter({ hasText: /wrong/i }).first()).toBeVisible();
  expect(modes).toEqual([]);
  // Browser runs are still recorded as attempts (profile › Submissions).
  await page.getByRole("button", { name: "Your profile" }).click();
  await expect(page.getByTestId("submissions").getByRole("row", { name: /Quest 1: Pip's Nests/ }).first()).toBeVisible();
});

test("an infinite loop is stopped and the next Run still works", async ({ page }) => {
  test.setTimeout(120_000);
  const modes = countRunRequests(page);
  await openFirstQuest(page, "Loop Trainer");
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def fib(self, n):\n        steps = 1\n        while steps > 0:\n            steps += 1\n");
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("cases-panel")).toContainText(/time|loop/i);
  await page.getByLabel("Python solution editor").fill(firstQuest.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").filter({ hasText: /pass/i })).toHaveCount(firstQuest.tests.run.length);
  expect(modes).toEqual([]);
});

test("if Python can't load, Run falls back to the server runner", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/pyodide/**", (route) => route.abort());
  const modes = countRunRequests(page);
  await openFirstQuest(page, "Fallback Trainer");
  await page.getByLabel("Python solution editor").fill(firstQuest.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").filter({ hasText: /pass/i })).toHaveCount(firstQuest.tests.run.length, { timeout: 60_000 });
  expect(modes).toEqual(["run"]);
});

test("only Submit counts toward the streak; Run basic doesn't", async ({ page }) => {
  test.setTimeout(120_000);
  const modes = countRunRequests(page);
  await openFirstQuest(page, "Streak Keeper");
  await page.getByLabel("Python solution editor").fill(firstQuest.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").first()).toBeVisible({ timeout: 60_000 });
  let saved = (await (await page.request.get("/api/progress")).json()).progress;
  expect(Object.keys(saved.activeDays ?? {})).toHaveLength(0);

  const submitted = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Submit all" }).click();
  const body = (await submitted).request().postDataJSON();
  expect(body.mode).toBe("submit");
  saved = (await (await page.request.get("/api/progress")).json()).progress;
  expect(saved.activeDays[body.localDate]).toBe(1);
  expect(saved.cleared[firstQuest.id]).toBeTruthy();
  expect(modes).toEqual(["submit"]);
});

test("the server's Run fallback no longer counts toward the streak", async ({ page }) => {
  await openFirstQuest(page, "Fallback Streak");
  const response = await postRun(page.request, { data: { source: firstQuest.solution.code, packSlug: forest.slug, challengeId: firstQuest.id, mode: "run" } });
  expect(response.status()).toBe(200);
  expect(Object.keys((await response.json()).progress.activeDays ?? {})).toHaveLength(0);
});
