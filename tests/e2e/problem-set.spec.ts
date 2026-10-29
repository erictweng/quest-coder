import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "./fixtures";
import { parseInline, plainText } from "../../lib/leetcode-text";

/**
 * Problem sets (Eric, 2026-10-29): LeetCode problems shown word for word, quests only, listed on the Quests page (not on
 * the map or in Campaigns). The first one is LeetCode 200, Number of Islands: Quests → Category = Graphs → open it →
 * LeetCode's statement in the combat log and the Notebook's Question tab (one component, one data source), no story
 * intro → Run basic passes the public cases → Submit clears it for 40 XP / 15 Gold.
 */
const pack = JSON.parse(readFileSync("content/server/problems-graphs.json", "utf8"));
const QUEST = pack.quests[0];
const LC = QUEST.leetcode;
const say = (text: string) => plainText(parseInline(text));
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const nav = (page: Page) => page.getByRole("navigation", { name: isPhone(page) ? "Main (phone)" : "Main", exact: true });

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

/** Every statement paragraph, constraint and the example outputs, as a reader sees them (marks dropped). */
async function expectVerbatim(statement: ReturnType<Page["getByTestId"]>) {
  await expect(statement.getByTestId("lc-title")).toHaveText(`${LC.number}. ${LC.title}`);
  await expect(statement.getByTestId("lc-difficulty")).toHaveText(LC.difficulty);
  const paragraphs = statement.getByTestId("lc-paragraphs").locator("p");
  await expect(paragraphs).toHaveText(LC.statement.map(say));
  await expect(statement.getByTestId("lc-example")).toHaveCount(LC.examples.length);
  for (const [i, example] of LC.examples.entries()) {
    await expect(statement.getByTestId("lc-example").nth(i).locator("pre")).toHaveText(`Input: ${example.input}\nOutput: ${example.output}`);
  }
  await expect(statement.getByTestId("lc-constraints").locator("li")).toHaveText(LC.constraints.map(say));
  await expect(statement.getByTestId("lc-source")).toContainText("Problem text is LeetCode's, word for word.");
  await expect(statement.getByRole("link", { name: /Open on LeetCode/ })).toHaveAttribute("href", "https://leetcode.com/problems/number-of-islands/");
  // Code tokens are in the monospace code font with ligatures off (`<=` must not turn into ≤).
  const code = statement.getByTestId("lc-constraints").locator("code").first();
  expect(await code.evaluate((el) => getComputedStyle(el).fontVariantLigatures)).toBe("none");
  expect(await code.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/mono|Menlo|Consolas/i);
}

/** Submit through the UI; a 429 (per-player runner budget) is a product rule, so wait and press again. */
async function submitPassing(page: Page) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Submit all" }).click();
    const r = await response;
    if (r.status() !== 429) {
      expect(r.status()).toBe(200);
      return r.json();
    }
    expect((await r.json()).code).toBe("rate_limited");
    await page.waitForTimeout(5_000);
  }
  throw new Error("Submit stayed rate limited");
}

test("Quests → Category Graphs → Number of Islands: LeetCode's text word for word, no story, Run passes, Submit clears for 40 XP", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, `Isle${Date.now() % 100000}`);

  // Quests page: the problem set row sits under Category = Graphs, Region cell "Problem set", open from the start.
  await nav(page).getByRole("button", { name: "Quests" }).click();
  await page.getByLabel("Category").selectOption({ label: "Graphs" });
  await expect(page).toHaveURL(/\/quests\?category=graphs$/);
  const rows = page.getByRole("table").locator("tbody tr:not(.mq-qtable__empty)");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Number of Islands");
  await expect(rows.first()).toContainText("Not started");
  if (!isPhone(page)) {
    await expect(rows.first()).toContainText("Problem set");
    await expect(rows.first()).toContainText("Graphs");
    await expect(rows.first()).toContainText("40 XP · 15 Gold");
  }
  await rows.first().getByRole("button", { name: "Start: Number of Islands" }).click();

  // The solve screen: starter code, LeetCode's statement where the question card goes, and no story of any kind.
  await expect(page).toHaveURL(/\/quest\/lc-200-number-of-islands$/);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(QUEST.starterCode);
  const log = page.getByTestId("combat-log");
  const statement = log.getByTestId("lc-statement");
  await expect(statement).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(page.getByTestId("story-strip")).toHaveCount(0);
  await expect(page.getByTestId("boss-intro")).toHaveCount(0);
  await expect(page.getByTestId("question-card")).toHaveCount(0);
  await expect(page.getByTestId("illustrated-statement")).toHaveCount(0);
  await expect(log.getByRole("button", { name: "▶ Story" })).toHaveCount(0);
  await expectVerbatim(statement);
  if (isPhone(page)) {
    // Phones: the combat log is below the editor, so the strip above it carries the same text.
    const strip = page.getByTestId("phone-question-strip");
    await expect(strip.getByTestId("phone-question-plain")).toHaveText(`${LC.number}. ${LC.title}: ${say(LC.statement[0])}`);
    await strip.getByRole("button", { name: "Question", exact: true }).click();
    await expectVerbatim(strip.getByTestId("phone-lc-statement"));
    await strip.getByRole("button", { name: "Question", exact: true }).click();
  }
  const axe = await new AxeBuilder({ page }).include("[data-testid=lc-statement]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // The Quest Notebook's Question tab: the same component and data, on parchment.
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const notebook = page.getByTestId("quest-notebook");
  await expectVerbatim(notebook.getByTestId("notebook-lc-statement"));
  await expect(notebook.getByTestId("notebook-question-card")).toHaveCount(0);
  await notebook.getByRole("button", { name: "Close" }).first().click();
  await expect(notebook).toHaveCount(0);

  // Run basic: the two LeetCode examples plus the diagonals case pass with a correct solution.
  await editor.fill(QUEST.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(log.getByTestId("cases-panel")).toBeVisible({ timeout: 90_000 });
  await expect(log.getByText("Basic checks passed.")).toBeVisible();
  await expect(statement).toHaveCount(0);
  // Editing brings the statement back above the (now stale) results.
  await editor.press("End");
  await editor.pressSequentially(" ");
  await expect(log.getByTestId("lc-statement")).toBeVisible();
  await editor.fill(QUEST.solution.code);

  // Submit: every hidden case passes, the quest clears and pays 40 XP / 15 Gold (no Shard, no boss finale).
  const body = await submitPassing(page);
  expect(body.passed).toBe(true);
  expect(body.reward).toMatchObject({ challengeId: QUEST.id, xp: 40, gold: 15, shards: 0 });
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
  const panel = page.getByTestId("completion-floating-panel");
  await expect(panel).toContainText("+40 XP · +15 Gold", { timeout: 30_000 });
  await expect(page.getByTestId("boss-finale")).toHaveCount(0);
  await expect(panel.getByTestId("completion-next")).toHaveText("Back to Quests");
  await panel.getByTestId("completion-next").click();
  await expect(page.getByRole("heading", { name: "All quests" })).toBeVisible();
  await page.getByLabel("Category").selectOption({ label: "Graphs" });
  await expect(rows.first()).toContainText("Cleared");
  expect(errors).toEqual([]);
});

test("a problem set never reaches the map or Campaigns", async ({ page }) => {
  await signIn(page, `IsleMap${Date.now() % 100000}`);
  await nav(page).getByRole("button", { name: "Campaigns" }).click();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await expect(page.getByText("Number of Islands")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Regions" })).not.toContainText("Graphs");
});
