import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

/** Forest boss call budget: code that recomputes the same values over and over is stopped early with a plain
 *  "too much repeated work" message, never the old "did not terminate, check base cases" advice. */
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const boss = pack.boss;
const NAIVE = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        if n <= 2:\n            return n\n        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n";
// Correct answers, but the naive recursion is redone 100 times: n = 10 needs 17,700 calls, over the 10,000 budget.
const REDONE = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        def ways(k):\n            if k <= 1:\n                return 1\n            return ways(k - 1) + ways(k - 2)\n        answer = 0\n        for _ in range(100):\n            answer = ways(n)\n        return answer\n";

async function openBoss(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  for (const quest of pack.quests) {
    const response = await page.request.post("/api/run", { data: { source: quest.solution.code, packSlug: pack.slug, challengeId: quest.id, mode: "submit" } });
    expect((await response.json()).passed, quest.id).toBe(true);
  }
  await page.goto(`/?quest=${boss.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip" });
  if (await skip.isVisible({ timeout: 2_000 }).catch(() => false)) await skip.click();
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 1_000 }).catch(() => false)) await close.click();
}

test("the boss stops repeated work early and says so plainly", async ({ page }) => {
  test.setTimeout(120_000);
  await openBoss(page, `Repeat${Date.now() % 1_000_000}`);
  expect(boss.budget).toEqual({ enabled: true, unit: "call", absoluteLimit: 10_000, failureMode: "hard_fail" });

  // Naive recursion is a correct idea and passes the small Run cases (n <= 10 needs at most 109 calls).
  await page.getByLabel("Python solution editor").fill(NAIVE);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 60_000 });

  // Run basic in the browser (Pyodide): the case that runs out of calls gets the new status and message.
  await page.getByLabel("Python solution editor").fill(REDONE);
  await page.getByRole("button", { name: "Run basic" }).click();
  const summary = page.getByTestId("result-summary");
  await expect(summary).toBeVisible({ timeout: 60_000 });
  await expect(summary).toContainText("repeated_work");
  await expect(summary.getByTestId("result-guidance")).toHaveText(
    "Too much repeated work: your answer logic may be right, but it recomputed the same value 3,106 times. Save answers you've already worked out."
  );
  await expect(summary).not.toContainText(/terminate|base case/i);
  const cases = page.getByTestId("cases-panel");
  await expect(cases.getByTestId("case-row").filter({ hasText: "passed" })).toHaveCount(2);
  await expect(cases).toContainText("too much repeated work: ways(1) was worked out 3,106 times; stopped after 10,001 calls (limit 10,000).");

  // The runner (Submit's referee) grades the same code the same way.
  const response = await page.request.post("/api/run", { data: { source: REDONE, packSlug: pack.slug, challengeId: boss.id, mode: "run" } });
  const body = await response.json();
  expect(body.status).toBe("repeated_work");
  const stopped = body.cases.find((item: { status: string }) => item.status === "repeated_work");
  expect(stopped.budget).toEqual({ enabled: true, limit: 10_000, used: 10_001, unit: "call", exceeded: true });
  expect(stopped.error).toMatchObject({ kind: "repeated_work", calls: 10_001, limit: 10_000, repeatedCall: "ways(1)", repeatedCount: 3_106 });

  // The castle staircase replay ends on the same verdict.
  await page.getByRole("button", { name: "View Animation" }).click();
  const log = page.getByTestId("combat-log");
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(log.getByTestId("stairs-outcome")).toHaveText("Too much repeated work");
});

test("a real infinite loop on the boss still gets the loop guard", async ({ page }) => {
  test.setTimeout(120_000);
  await openBoss(page, `Loop${Date.now() % 1_000_000}`);
  const response = await page.request.post("/api/run", { data: { source: "class Solution:\n    def climbStairs(self, n: int) -> int:\n        steps = 1\n        while steps > 0:\n            steps += 1\n", packSlug: pack.slug, challengeId: boss.id, mode: "run" } });
  expect((await response.json()).status).toBe("loop_guard");
});
