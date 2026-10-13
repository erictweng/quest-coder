import { readFileSync } from "node:fs";
import { expect, type Page, postRun, test } from "./fixtures";

// The runner records every whole-number local on the replay (not only a fixed name list), and the castle staircase
// finds the loop's pair by how the values move. These loops used to replay as a knight standing on step 0.
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const M = "class Solution:\n    def climbStairs(self, n: int) -> int:\n";
const PREV2_PREV1 = M + "        prev2, prev1 = 1, 1\n        for _ in range(2, n + 1):\n            current = prev1 + prev2\n            prev2 = prev1\n            prev1 = current\n        return prev1\n";
const ONE_TWO = M + "        one, two = 1, 1\n        for k in range(2, n + 1):\n            one, two = two, one + two\n        return two\n";
const NO_PAIR = M + "        table = [1] * (n + 1)\n        for s in range(2, n + 1):\n            table[s] = table[s - 1] + table[s - 2]\n        return table[n]\n";
const shots = process.env.REPLAY_INTS_SHOTS;

async function openBoss(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  for (const item of pack.quests) {
    const response = await postRun(page.request, { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
    expect((await response.json()).passed, item.id).toBe(true);
  }
  await page.goto(`/?quest=${pack.boss.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip" });
  if (await skip.isVisible({ timeout: 2_000 }).catch(() => false)) await skip.click();
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 1_000 }).catch(() => false)) await close.click();
}

async function runAndWatch(page: Page, code: string) {
  await page.getByLabel("Python solution editor").fill(code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "View Animation" }).click();
}

test("a prev2/prev1 loop with a temp variable climbs the staircase in the player's own names (browser Run)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  // Evidence shots use still frames (each beat's end state) so they don't catch a coin mid-flight.
  if (shots) await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoss(page, "Prev Ranger");
  await runAndWatch(page, PREV2_PREV1);
  const log = page.getByTestId("combat-log");
  const scene = log.getByTestId("stairs-scene");
  await expect(scene).toHaveAttribute("data-mode", "loop");
  await expect(scene.getByTestId("stairs-note")).toHaveCount(0);

  // One loop step per pass (two statements move the pair each pass, still 9 steps for n = 10).
  const label = log.getByTestId("beat-label");
  for (let i = 0; i < 60 && !(await label.innerText()).startsWith("Loop step 3 of 9 · beat 1"); i += 1) await log.getByRole("button", { name: "Step ▶" }).click();
  await expect(scene).toHaveAttribute("data-beat", "add");
  await expect(scene.getByTestId("stairs-merge")).toHaveText("2 + 3 = 5");
  await expect(scene.getByTestId("pouch-slot-a")).toContainText("prev2");
  await expect(scene.getByTestId("pouch-slot-b")).toContainText("prev1");
  await expect(scene.getByTestId("beat-code")).toContainText("prev1 = current");
  if (shots) await page.screenshot({ path: `${shots}/forest-boss-prev2-prev1-add-1920.png` });
  for (const beat of ["slide", "forget", "store"]) {
    await log.getByRole("button", { name: "Step ▶" }).click();
    await expect(scene).toHaveAttribute("data-beat", beat);
  }
  await expect(scene.getByTestId("change-prev2")).toHaveText("prev2 2 → 3");
  await expect(scene.getByTestId("change-prev1")).toHaveText("prev1 3 → 5");
  await expect(scene.getByTestId("stair-4")).toHaveAttribute("data-state", "held");
  if (shots) {
    await page.screenshot({ path: `${shots}/forest-boss-prev2-prev1-store-1920.png` });
    await scene.screenshot({ path: `${shots}/forest-boss-prev2-prev1-store-scene.png` });
  }
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(scene.getByTestId("stairs-outcome")).toContainText("Summit reached: 89 routes");
  await expect(scene.getByTestId("stair-10")).toHaveAttribute("data-value", "89");
});

test("one/two on the runner (browser Python unavailable) replays the same way", async ({ page }) => {
  test.setTimeout(120_000);
  // Force the server fallback: the runner (not Pyodide) records this replay.
  await page.route("**/pyodide/**", (route) => route.abort());
  await openBoss(page, "Pair Ranger");
  await runAndWatch(page, ONE_TWO);
  const log = page.getByTestId("combat-log");
  const scene = log.getByTestId("stairs-scene");
  await expect(scene).toHaveAttribute("data-mode", "loop");
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(scene.getByTestId("stairs-outcome")).toContainText("Summit reached: 89 routes");
  await expect(scene.getByTestId("pouch-slot-a")).toContainText("one");
  await expect(scene.getByTestId("pouch-slot-b")).toContainText("two");
  await expect(scene.getByTestId("stair-10")).toHaveAttribute("data-value", "89");
});

test("a loop with no value pair gets a plain note instead of a guessed pouch", async ({ page }) => {
  test.setTimeout(120_000);
  await openBoss(page, "Table Ranger");
  await runAndWatch(page, NO_PAIR);
  const scene = page.getByTestId("combat-log").getByTestId("stairs-scene");
  await expect(scene).toHaveAttribute("data-mode", "unknown");
  await expect(scene.getByTestId("stairs-note")).toContainText("No two numbers were seen handing their values along");
  await expect(scene.getByTestId("stairs-pouch")).toHaveCount(0);
});
