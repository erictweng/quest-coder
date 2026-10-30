import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, type Page, postRun, test } from "./fixtures";
import { parseInline, plainText } from "../../lib/leetcode-text";

/**
 * Story intros, and what replaces them.
 *
 * Old Bramblehorn (LeetCode 70) is `presentation: "interactive"` since Eric's 2026-10-29 decision: the combat log shows
 * LeetCode's statement word for word (no story strip, no illustrated statement, no boss intro card, no ▶ Story), Run
 * basic swaps it for the results and the castle-stairs replay as before, and editing brings it back.
 *
 * The story strip itself (first open plays once per browser; Pause; Skip; ▶ Story replays it; a card over the editor
 * on phones; reduced-motion stills) is checked on Pip's Nests, the Forest's first quest, which keeps its opening story.
 * The pack-`story` illustrated statement has no live content left (Bramblehorn was its only user); its data shape stays
 * covered by tests/unit/story-content.test.ts and tests/unit/story-beats.test.ts.
 */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const BOSS = forest.boss;
const PIP = forest.quests[0];
const pipLesson = JSON.parse(readFileSync("content/teaching/forest-of-patience.json", "utf8")).find((l: { id: string }) => l.id === PIP.id);
const say = (text: string) => plainText(parseInline(text));

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

/** Clears the Forest quests through the API so the boss is unlocked, then opens it. */
async function openBoss(page: Page, name: string) {
  await signIn(page, name);
  for (const quest of forest.quests) {
    const run = await (await postRun(page.request, { data: { source: quest.solution.code, packSlug: forest.slug, challengeId: quest.id, mode: "submit" } })).json();
    expect(run.passed, `${quest.id} cleared`).toBe(true);
  }
  await page.goto(`/?quest=${BOSS.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
}

const log = (page: Page) => page.getByTestId("combat-log");
const strip = (page: Page) => page.getByTestId("story-strip");

async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations, `${context}: ${JSON.stringify(results.violations, null, 2)}`).toEqual([]);
}

test("Old Bramblehorn opens on LeetCode 70 word for word: no story, no boss intro; Run basic shows results and the stairs replay", async ({ page }) => {
  test.setTimeout(120_000);
  await openBoss(page, `Lc70${Date.now() % 100000}`);
  const statement = log(page).getByTestId("lc-statement");
  await expect(statement).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByTestId("boss-intro")).toHaveCount(0);
  await expect(log(page).getByTestId("illustrated-statement")).toHaveCount(0);
  await expect(log(page).getByRole("button", { name: "▶ Story" })).toHaveCount(0);
  await expect(statement.getByTestId("lc-title")).toHaveText("70. Climbing Stairs");
  await expect(statement.getByTestId("lc-paragraphs").locator("p")).toHaveText(BOSS.leetcode.statement.map(say));
  await expect(statement.getByTestId("lc-example")).toHaveCount(2);
  await expect(statement.getByTestId("lc-constraints")).toHaveText("1 <= n <= 45");
  await expect(statement.getByRole("link", { name: /Open on LeetCode/ })).toHaveAttribute("href", "https://leetcode.com/problems/climbing-stairs/");
  // The playground replaces the Worked example on interactive problems (tests/e2e/problem-playground.spec.ts); the
  // Notebook's Question tab has the same text.
  await expect(page.getByTestId("open-worked-example")).toHaveCount(0);
  await expect(log(page).getByTestId("log-playground").getByTestId("playground")).toBeVisible();
  await expectAccessible(page, "LeetCode statement");
  // Pixel 7 emulation leaves the page scrolled so the editor overlaps the fixed toggle's hit point; the toggle itself
  // is on screen (button checked by name), so phones dispatch the click.
  const toggle = page.getByRole("button", { name: "Open quest notebook" });
  if ((page.viewportSize()?.width ?? 1280) < 640) await toggle.dispatchEvent("click"); else await toggle.click();
  await expect(page.getByTestId("notebook-lc-statement").getByTestId("lc-paragraphs").locator("p")).toHaveText(BOSS.leetcode.statement.map(say));
  await page.getByTestId("quest-notebook").getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByTestId("quest-notebook")).toHaveCount(0);

  // Run basic: the results replace the statement and View Animation shows the castle-stairs replay as before.
  const editor = page.getByLabel("Python solution editor");
  await editor.fill(BOSS.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(log(page).getByTestId("cases-panel")).toBeVisible({ timeout: 60_000 });
  await expect(statement).toHaveCount(0);
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(log(page).getByTestId("replay-view")).toBeVisible();
  // Editing pauses the replay and brings the statement back.
  await editor.press("End");
  await editor.pressSequentially(" ");
  await expect(log(page).getByTestId("replay-paused")).toBeVisible();
  await expect(log(page).getByTestId("lc-statement")).toBeVisible();

  // Opening it again never plays a story either.
  await page.goto(`/?quest=${BOSS.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(strip(page)).toHaveCount(0);
  await expect(log(page).getByTestId("lc-statement")).toBeVisible();
});

test("first open plays the story once; Pause holds it; Skip shows the question; ▶ Story replays it", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, `Story${Date.now() % 100000}`);
  await page.goto(`/?quest=${PIP.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const phone = (page.viewportSize()?.width ?? 1280) < 640;

  // The strip: in the combat log on desktop, a card over the editor on phones.
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-placement", phone ? "overlay" : "log");
  if (phone) {
    await expect(page.getByTestId("story-overlay")).toBeVisible();
    await expect(strip(page)).toHaveAttribute("role", "dialog");
    expect(await strip(page).evaluate((el) => getComputedStyle(el.parentElement!).position)).toBe("fixed");
  } else {
    await expect(log(page).getByTestId("story-strip")).toBeVisible();
    // The editor stays usable beside it.
    const editor = page.getByLabel("Python solution editor");
    await editor.click();
    await editor.pressSequentially("# ready");
    await expect(editor).toHaveValue(/# ready/);
  }
  await expect(page.getByTestId("story-caption")).toHaveText(pipLesson.story[0].caption);
  await expect(page.getByTestId("story-caption")).toHaveAttribute("aria-live", "polite");
  await expect(page.getByRole("button", { name: "⏸ Pause" })).toBeVisible();
  await expectAccessible(page, "story strip");

  // It advances by itself to beat 2, then Pause holds the beat.
  await expect(strip(page)).toHaveAttribute("data-beat", "1", { timeout: 8_000 });
  await expect(page.getByTestId("story-caption")).toHaveText(pipLesson.story[1].caption);
  await page.getByRole("button", { name: "⏸ Pause" }).click();
  const beat = await strip(page).getAttribute("data-beat");
  await page.waitForTimeout(1_500);
  await expect(strip(page)).toHaveAttribute("data-beat", beat!);
  await page.getByRole("button", { name: "▶ Play" }).click();

  // Skip → the question card is the combat log's empty state.
  await strip(page).getByRole("button", { name: "Skip" }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(log(page).getByTestId("question-card")).toBeVisible();

  // Seen: opening it again (a fresh page load) doesn't play it, but ▶ Story in the combat log header replays it.
  expect(await page.evaluate((id) => localStorage.getItem(`quest-coder:story-seen:${id}`), PIP.id)).toBe("seen");
  await page.goto(`/?quest=${PIP.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(log(page).getByTestId("question-card")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(strip(page)).toHaveCount(0);
  await log(page).getByRole("button", { name: "▶ Story" }).click();
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-beat", "0");
  await strip(page).getByRole("button", { name: "Skip" }).click();
  await expect(strip(page)).toHaveCount(0);
});

test("reduced motion: a still per scene, Next steps through, Done ends the intro", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, `Still${Date.now() % 100000}`);
  await page.goto(`/?quest=${PIP.id}`);
  await expect(strip(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "⏸ Pause" })).toHaveCount(0);
  await expect(strip(page)).toContainText(`Scene 1 of ${pipLesson.story.length}`);
  await page.waitForTimeout(3_000);
  await expect(strip(page)).toHaveAttribute("data-beat", "0");
  const next = strip(page).getByRole("button", { name: "Next ▶" });
  for (let i = 1; i < pipLesson.story.length; i++) {
    await next.click();
    await expect(strip(page)).toHaveAttribute("data-beat", String(i));
    await expect(page.getByTestId("story-caption")).toHaveText(pipLesson.story[i].caption);
  }
  await strip(page).getByRole("button", { name: "Done", exact: true }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(log(page).getByTestId("question-card")).toBeVisible();
});

// No "quest without a story" test: every public quest has an opening story or LeetCode's own text (interactive), so
// the generic empty state can't be reached with real content. tests/unit/every-quest-has-a-story.test.ts keeps that true.
