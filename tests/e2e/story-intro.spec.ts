import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

/**
 * Story intro + illustrated statement (pack `story`): the first open of Old Bramblehorn plays the 6-beat strip in the
 * combat log (desktop) or as a card over the editor (phones); Skip leaves the illustrated statement as the log's empty
 * state; the intro plays once per browser; ▶ Story replays it; Run basic swaps the log to the replay as before.
 */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const BOSS = forest.boss;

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
    const run = await (await page.request.post("/api/run", { data: { source: quest.solution.code, packSlug: forest.slug, challengeId: quest.id, mode: "submit" } })).json();
    expect(run.passed, `${quest.id} cleared`).toBe(true);
  }
  await page.goto(`/?quest=${BOSS.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
}

const log = (page: Page) => page.getByTestId("combat-log");
const strip = (page: Page) => page.getByTestId("story-strip");
const statement = (page: Page) => log(page).getByTestId("illustrated-statement");

async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations, `${context}: ${JSON.stringify(results.violations, null, 2)}`).toEqual([]);
}

test("first open plays the story once; Skip leaves the illustrated statement; ▶ Story replays it; Run basic shows the replay", async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Story${Date.now() % 100000}`;
  await openBoss(page, name);
  const phone = (page.viewportSize()?.width ?? 1280) < 640;

  // The strip: in the combat log on desktop, a card over the editor on phones. No old boss intro card.
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-placement", phone ? "overlay" : "log");
  await expect(page.getByTestId("boss-intro")).toHaveCount(0);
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
  await expect(strip(page)).toContainText("Story · Old Bramblehorn");
  await expect(page.getByTestId("story-caption")).toContainText("You emerge beside the Heartwood shrine");
  await expect(page.getByTestId("story-caption")).toHaveAttribute("aria-live", "polite");
  await expect(strip(page).locator(".mq-story__beats i")).toHaveCount(6);
  await expect(page.getByRole("button", { name: "⏸ Pause" })).toBeVisible();
  await expectAccessible(page, "story strip");

  // It advances by itself: beat 2 (Bramblehorn uproots) after 2.5 s.
  await expect(strip(page)).toHaveAttribute("data-beat", "1", { timeout: 6_000 });
  await expect(page.getByTestId("story-caption")).toContainText("Bramblehorn uproots");
  // Pause holds the beat.
  await page.getByRole("button", { name: "⏸ Pause" }).click();
  const beat = await strip(page).getAttribute("data-beat");
  await page.waitForTimeout(1_500);
  await expect(strip(page)).toHaveAttribute("data-beat", beat!);
  await page.getByRole("button", { name: "▶ Play" }).click();

  // Skip → the illustrated statement is the combat log's empty state: 3 panels, the example, the links.
  await strip(page).getByRole("button", { name: "Skip" }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(statement(page)).toBeVisible();
  await expect(statement(page).getByTestId("story-panel")).toHaveCount(3);
  await expect(statement(page)).toContainText("Count all the ways to reach the top.");
  await expect(statement(page)).toContainText("Each move goes upward by 1 or 2 steps.");
  await expect(statement(page)).toContainText("Land exactly on top and stop.");
  await expect(statement(page).getByTestId("story-example")).toContainText("climbStairs(3) → 3");
  await expect(statement(page).getByTestId("story-example")).toContainText("climbStairs(5) → 8");
  await expect(statement(page)).toContainText("Full text: Quest Notebook › Question");
  await expect(statement(page)).toContainText("Run basic checks the examples; Submit Boss runs every test.");
  await expectAccessible(page, "illustrated statement");

  // Seen: opening it again (a fresh page load) doesn't play it, but ▶ Story in the combat log header replays it.
  expect(await page.evaluate((id) => localStorage.getItem(`quest-coder:story-seen:${id}`), BOSS.id)).toBe("seen");
  await page.goto(`/?quest=${BOSS.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(statement(page)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(strip(page)).toHaveCount(0);
  await log(page).getByRole("button", { name: "▶ Story" }).click();
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-beat", "0");
  await strip(page).getByRole("button", { name: "Skip" }).click();
  await expect(strip(page)).toHaveCount(0);

  // Run basic: the result replaces the statement and View Animation shows the castle-stairs replay as before.
  await page.getByLabel("Python solution editor").fill(BOSS.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(log(page).getByTestId("cases-panel")).toBeVisible({ timeout: 60_000 });
  await expect(statement(page)).toHaveCount(0);
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(log(page).getByTestId("replay-view")).toBeVisible();
});

test("reduced motion: a still per scene, Next steps through, Done ends the intro", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoss(page, `Still${Date.now() % 100000}`);
  await expect(strip(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "⏸ Pause" })).toHaveCount(0);
  await expect(strip(page)).toContainText("Scene 1 of 6");
  await page.waitForTimeout(3_000);
  await expect(strip(page)).toHaveAttribute("data-beat", "0");
  const next = strip(page).getByRole("button", { name: "Next ▶" });
  await next.click();
  await expect(strip(page)).toHaveAttribute("data-beat", "1");
  await next.click();
  await next.click();
  await expect(page.getByTestId("story-caption")).toHaveClass(/is-taunt/);
  await expect(page.getByTestId("story-caption")).toContainText("Let’s see whether you’ve learned any patience.");
  await next.click();
  await expect(page.getByTestId("story-caption")).toContainText("One step or two");
  await next.click();
  await expect(strip(page)).toHaveAttribute("data-beat", "5");
  await strip(page).getByRole("button", { name: "Done", exact: true }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(statement(page)).toBeVisible();
});

test("a quest without a story keeps the old empty state and no ▶ Story chip", async ({ page }) => {
  await signIn(page, `Plain${Date.now() % 100000}`);
  await page.goto("/?quest=dragon-chests-wanted");
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await expect(statement(page)).toHaveCount(0);
  await expect(log(page).getByRole("button", { name: "▶ Story" })).toHaveCount(0);
  await expect(log(page)).toContainText("Run basic cases or submit the full suite.");
});
