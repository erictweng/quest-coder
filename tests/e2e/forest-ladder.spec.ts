import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "./fixtures";
import type { TutorialWorkflow } from "../../lib/tutorial-workflow";

/**
 * Forest of Patience LeetCode ladder: Pip (509) → Ulla (1137) → Mallow (746) → Old Bramblehorn (70, unchanged).
 * Real solve screen, desktop (chromium-full) and phone (mobile-chromium-smoke): story intro, the question card in the
 * combat log and the SAME card in the Notebook, the worked example frame by frame, the closed Solution gate, the
 * repeated-work stop, the player's own thorn-steps replay, and the success-only payoff after a real Submit.
 * FOREST_LADDER_SHOTS=<dir> saves the evidence screenshots (the editor is blurred in shots taken after code is typed).
 */
test.setTimeout(600_000);
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const lessons: TutorialWorkflow[] = JSON.parse(readFileSync("content/teaching/forest-of-patience.json", "utf8"));
const cards: Record<string, { plain: string; steps: string[]; inputs: string[]; output: string; why: string }> = JSON.parse(readFileSync("content/teaching/forest-of-patience-cards.json", "utf8"));
const shots = process.env.FOREST_LADDER_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
// Evidence widths (1920 desktop, 390 phone): FOREST_LADDER_WIDTH overrides the project's viewport.
const width = Number(process.env.FOREST_LADDER_WIDTH || 0);
if (width) test.use({ viewport: { width, height: width < 600 ? 844 : 1080 } });
const SHORT: Record<string, string> = { "patience-pip-nests": "pip", "patience-ulla-moths": "ulla", "patience-mallow-thorns": "mallow" };
// A frame worth a still: Pip's answer climbing up, Ulla's ledger answering night 4, Mallow's two ways onto step 2.
const KEY_FRAME: Record<string, number> = { "patience-pip-nests": 5, "patience-ulla-moths": 8, "patience-mallow-thorns": 2 };
// Correct answers that are NOT the references (the Solution gate keeps those); used for the UI Submit.
const OTHER_CORRECT: Record<string, string> = {
  "patience-pip-nests": "class Solution:\n    def fib(self, n):\n        a, b = 0, 1\n        for _ in range(n):\n            a, b = b, a + b\n        return a\n",
  "patience-ulla-moths": "class Solution:\n    def tribonacci(self, n):\n        t = [0, 1, 1]\n        for _ in range(n):\n            t = [t[1], t[2], t[0] + t[1] + t[2]]\n        return t[0]\n",
  "patience-mallow-thorns": "class Solution:\n    def minCostClimbingStairs(self, cost):\n        dp = [0, 0]\n        for i in range(2, len(cost) + 1):\n            dp.append(min(dp[i - 1] + cost[i - 1], dp[i - 2] + cost[i - 2]))\n        return dp[-1]\n",
};
// Ulla without her ledger, asked 50 times over: far more than 1,000 calls on a public case, so even Run stops it.
const FORGETFUL_TWICE = "class Solution:\n    def tribonacci(self, n):\n        for _ in range(50):\n            self.count(n)\n        return self.count(n)\n\n    def count(self, n):\n        if n == 0:\n            return 0\n        if n <= 2:\n            return 1\n        return self.count(n - 1) + self.count(n - 2) + self.count(n - 3)\n";
const plain = (text: string) => text.replace(/`/g, "");

async function signIn(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Ladder${Date.now() % 100000000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
}
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}-${page.viewportSize()!.width}.png` });
}
/** Evidence after code was typed: blur the editor so no solution ends up in a committed screenshot. */
async function shotBlurred(page: Page, name: string) {
  if (!shots) return;
  const editor = page.getByLabel("Python solution editor");
  await editor.evaluate((el) => { (el.parentElement as HTMLElement).style.filter = "blur(7px)"; });
  await shot(page, name);
  await editor.evaluate((el) => { (el.parentElement as HTMLElement).style.filter = ""; });
}
async function submitWithRetry(page: Page, label: string) {
  let body: { passed: boolean; code?: string; progress?: { cleared: Record<string, unknown> } } | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    const responsePromise = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST");
    await page.getByRole("button", { name: label, exact: true }).click();
    body = await (await responsePromise).json();
    if (body?.code !== "rate_limited") break;
    await page.waitForTimeout(5000);
  }
  return body!;
}

test("Forest ladder: story, question card = Run case, worked example, Notebook, repeated work, thorn replay and payoff", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page);
  for (const lesson of lessons) {
    const q = pack.quests.find((item: { id: string }) => item.id === lesson.id), name = SHORT[lesson.id];
    // ---- story intro: plays by itself the first time, with the lesson's own pictures
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(`/?quest=${q.id}`);
    await expect(page.getByLabel("Python solution editor")).toBeVisible();
    const strip = page.getByTestId("story-strip");
    await expect(strip).toBeVisible();
    await expect(strip.getByTestId("teaching-scene")).toHaveAttribute("data-actor", name);
    await expect(strip).toContainText(lesson.story[0].caption);
    await page.waitForTimeout(1200);
    await shot(page, `${name}-intro`);
    // A mid-story still (Pip's nests, Ulla's moths, Mallow's thorn steps) for the evidence set.
    if (shots) {
      await expect(strip.getByTestId("story-caption")).toHaveText(lesson.story[6].caption, { timeout: 40_000 });
      await page.waitForTimeout(900);
      await shot(page, `${name}-intro-mid`);
    }
    await strip.getByRole("button", { name: "Skip", exact: true }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    // ---- the coding state: the question card in the combat log (before any Run)
    const card = page.getByTestId("question-card");
    await expect(card).toBeVisible();
    const detail = cards[lesson.id];
    await expect(card.getByTestId("question-flavour")).toHaveText(lesson.hook);
    await expect(card.getByTestId("question-plain")).toContainText(plain(detail.plain));
    const steps = card.getByTestId("question-steps").locator("li");
    await expect(steps).toHaveCount(detail.steps.length);
    for (let s = 0; s < detail.steps.length; s++) await expect(steps.nth(s)).toHaveText(plain(detail.steps[s]));
    await expect(card.getByTestId("question-output")).toHaveText(plain(detail.output));
    await expect(card.getByTestId("question-why")).toHaveText(`Why: ${plain(detail.why)}`);
    // Eric 2026-10-08: the card's Example is the first Run basic case.
    const method = q.entrypoint.split(".").at(-1);
    const first = q.tests.run[0];
    await expect(card.getByTestId("question-example")).toHaveText(`${method}(${JSON.stringify(Object.values(first.input)[0]).replace(/,/g, ", ")}) → ${first.expected}`);
    await expect(page.getByTestId("question-reference")).toContainText(lesson.reference!);
    await expect(page.getByTestId("cases-panel")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `${name}-coding`);
    // ---- worked example: every frame, real numbers, no progress, editor untouched
    const editor = page.getByLabel("Python solution editor"); const starter = await editor.inputValue();
    expect(starter).toBe(q.starterCode);
    await page.getByTestId("open-worked-example").click();
    const player = page.getByTestId("tutorial-worked-example");
    await expect(player).toHaveAttribute("data-quest", lesson.id);
    const example = lesson.examples[0];
    for (let i = 0; i < example.frames.length; i++) {
      await expect(player).toHaveAttribute("data-step", String(i));
      await expect(player.getByTestId("teaching-caption")).toContainText(example.frames[i].caption);
      await expect(player.getByTestId("teaching-caption")).toContainText(example.frames[i].title!);
      await expect(player.getByTestId("teaching-scene")).toHaveAttribute("data-scene", example.frames[i].visual.kind);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (i === KEY_FRAME[lesson.id]) { await player.scrollIntoViewIfNeeded(); await shot(page, `${name}-example`); }
      if (i < example.frames.length - 1) await player.getByRole("button", { name: "Next →", exact: true }).click();
    }
    await expect(player.getByTestId("teaching-result")).toContainText(example.resultText);
    if (lesson.id === "patience-ulla-moths") await expect(player).toContainText("For night 20: 55 calls instead of 128,287.");
    await player.scrollIntoViewIfNeeded();
    await shot(page, `${name}-example-end`);
    await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);
    await player.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByTestId("open-worked-example")).toBeFocused();
    expect(await editor.inputValue()).toBe(starter);
    // ---- the Notebook: the SAME card, the story prose, the LeetCode reference, the closed Solution gate
    await page.getByRole("button", { name: "Open quest notebook" }).click();
    const bookCard = page.getByTestId("notebook-question-card");
    await expect(bookCard.getByTestId("question-why")).toHaveText(`Why: ${plain(detail.why)}`);
    await expect(bookCard.getByTestId("question-example")).toHaveText(await card.getByTestId("question-example").textContent() ?? "");
    await expect(page.getByTestId("problem-statement")).toContainText(lesson.notebook[1].split("\n")[1]);
    await expect(page.getByTestId("problem-statement")).toContainText(lesson.reference!);
    await shot(page, `${name}-notebook`);
    await page.getByRole("tab", { name: "Solution", exact: true }).click();
    await expect(page.getByText("Solution is hidden", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Reference solution")).toHaveCount(0);
    await page.getByTestId("quest-notebook").getByRole("button", { name: "Close", exact: true }).click();
    // ---- Ulla: counting without a ledger stops with the repeated-work message (shown on Run: the e2e runner's Submit is the public cases)
    if (lesson.id === "patience-ulla-moths") {
      await editor.fill(FORGETFUL_TWICE);
      await page.getByRole("button", { name: "Run basic", exact: true }).click();
      await expect(page.getByTestId("cases-panel")).toContainText(/repeated work/i, { timeout: 60_000 });
      await expect(page.getByTestId("cases-panel")).toContainText(/count\(\d+\) was worked out/);
      await shotBlurred(page, `${name}-slow`);
    }
    // ---- Mallow: the player's own run replays on the thorn steps with their dp marks
    if (lesson.id === "patience-mallow-thorns") {
      await editor.fill(OTHER_CORRECT[lesson.id]);
      await page.getByRole("button", { name: "Run basic", exact: true }).click();
      await expect(page.getByTestId("cases-panel")).toBeVisible({ timeout: 60_000 });
      await page.getByRole("button", { name: "View Animation", exact: true }).click();
      const thorns = page.getByTestId("thorn-steps");
      await expect(thorns).toBeVisible();
      await page.getByTestId("combat-log").getByRole("button", { name: "⏭ End" }).click();
      await expect(thorns).toHaveAttribute("data-outcome", "passed");
      await expect(thorns).toContainText("Return 6: the fewest pricks to reach the landing.");
      await expect(page.getByTestId("thorn-mark-10")).toHaveText("6");
      await thorns.scrollIntoViewIfNeeded();
      await shotBlurred(page, `${name}-replay`);
    }
    // ---- Run basic never pays off; a real passing Submit does, with the lesson's own line
    await editor.fill(OTHER_CORRECT[lesson.id]);
    await page.getByRole("button", { name: "Run basic", exact: true }).click();
    await expect(page.getByTestId("cases-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
    const body = await submitWithRetry(page, "Submit all");
    expect(body.passed, JSON.stringify(body)).toBe(true);
    const skip = page.getByTestId("submit-moment").getByRole("button", { name: "Skip", exact: true });
    if (await skip.isVisible({ timeout: 3_000 }).catch(() => false)) await skip.click().catch(() => {});
    const payoff = page.getByTestId("forest-clear-transition");
    await expect(payoff).toHaveText(lesson.success, { timeout: 60_000 });
    await shotBlurred(page, `${name}-clear`);
    expect(body.progress?.cleared[q.id]).toBeTruthy();
  }
  // The boss's grading is unchanged and it opens after the three new quests, now on LeetCode 70's own text
  // (presentation "interactive", Eric 2026-10-29) instead of a story intro.
  await page.goto(`/?quest=${pack.boss.id}`);
  await expect(page.getByTestId("combat-log").getByTestId("lc-statement")).toContainText("70. Climbing Stairs");
  await expect(page.getByTestId("story-strip")).toHaveCount(0);
  expect(errors).toEqual([]);
});
