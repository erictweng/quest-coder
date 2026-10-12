import { expect, test, type Page, expectWorkedExampleBeforeRun, skipIntroAndStory, submitPassing } from "./fixtures";
import { readFileSync } from "node:fs";

/** Tutorial Island · the Numerology Goblin: Grizzle's Cauldron in the combat log (preview, then the real replay). */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const goblin = JSON.parse(readFileSync("content/server/tutorial-island-numerology-goblin.json", "utf8"));
type Item = { id: string; solution: { code: string } };

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function closeIntro(page: Page) {
  await skipIntroAndStory(page);
}

/** The Goblin opens after the Dragon; its boss after Quests 1-5. */
async function clearUpTo(page: Page, goblinQuests: number) {
  for (const item of [...dragon.quests, dragon.boss] as Item[]) {
    await submitPassing(page, dragon.slug, item);
  }
  for (const item of (goblin.quests as Item[]).slice(0, goblinQuests)) {
    await submitPassing(page, goblin.slug, item);
  }
}

async function runAndWatch(page: Page, source: string) {
  await page.getByLabel("Python solution editor").fill(source);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
}

test("the boss previews 9875, then replays every digit, pour and round down to the lucky digit", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Cauldron Watcher");
  await clearUpTo(page, goblin.quests.length);
  await page.goto(`/?quest=${goblin.boss.id}`);
  await closeIntro(page);

  // Before the first Run the combat log shows the question with its worked example; the scene appears in the replay.
  await expectWorkedExampleBeforeRun(page, "goblin-cauldron");

  await runAndWatch(page, goblin.boss.solution.code);
  const scene = page.getByTestId("goblin-cauldron");
  await expect(scene).toHaveAttribute("data-kind", "start");
  const step = page.getByRole("button", { name: "Step ▶" });
  await step.click();
  await expect(scene).toHaveAttribute("aria-label", /^Peek: 5 into the stew \(total 5\)\. Snip! 9875 → 987\./);
  await expect(scene.locator(".mq-gc-say")).toHaveText("Peek: 5 into the stew (total 5). Snip! 9875 → 987.");
  await expect(page.getByTestId("editor-replay-status")).toContainText("line 6");
  const kinds: string[] = ["digit"];
  for (let i = 0; i < 11; i += 1) {
    await step.click();
    kinds.push((await scene.getAttribute("data-kind")) ?? "");
  }
  expect(kinds).toEqual(["digit", "digit", "digit", "digit", "pour", "digit", "digit", "pour", "digit", "digit", "pour", "end"]);
  await expect(page.getByTestId("goblin-history")).toHaveText("9875 → 29 → 11 → 2");
  await expect(scene.locator(".mq-gc-dg.is-lucky")).toHaveText("2");
  await expect(scene).toHaveAttribute("aria-label", /^One digit left: 2, your lucky number\./);
  // Phones: the tiles wrap inside the combat log, never widening the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("if instead of while keeps 29 in an ember outline and says the spell stopped after one round", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Lazy Cauldron");
  await clearUpTo(page, goblin.quests.length);
  await page.goto(`/?quest=${goblin.boss.id}`);
  await closeIntro(page);
  await runAndWatch(page, goblin.boss.solution.code.replace("    while num >= 10:\n", "    if num >= 10:\n"));
  await page.getByRole("button", { name: "⏭" }).first().click();
  const scene = page.getByTestId("goblin-cauldron");
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene.locator(".mq-gc-dg.is-bad")).toHaveCount(2);
  await expect(scene.locator(".mq-gc-say")).toHaveText("Your code returned 29: still 2 digits. The spell stopped after one round (9875 → 29); it has to go again while num >= 10.");
});

test("Quest 1 reuses the cauldron to peek; Quest 4's tax form keeps the generic replay", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Goblin Intern");
  await clearUpTo(page, 3);
  const peek = goblin.quests[0];
  await page.goto(`/?quest=${peek.id}`);
  await skipIntroAndStory(page);
  await expectWorkedExampleBeforeRun(page, "goblin-cauldron");
  await runAndWatch(page, peek.solution.code);
  await expect(page.getByTestId("goblin-cauldron")).toHaveAttribute("data-quest", "peek");
  await page.getByRole("button", { name: "Step ▶" }).click();
  const scene = page.getByTestId("goblin-cauldron");
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene.locator(".mq-gc-dg.is-peek")).toHaveText("4");

  const tax = goblin.quests[3];
  await page.goto(`/?quest=${tax.id}`);
  await skipIntroAndStory(page);
  await expect(page.getByRole("button", { name: "Run basic" })).toBeVisible();
  await expect(page.getByTestId("goblin-cauldron")).toHaveCount(0);
  await runAndWatch(page, tax.solution.code);
  await expect(page.getByTestId("replay-view")).toBeVisible();
  await expect(page.getByTestId("goblin-cauldron")).toHaveCount(0);
});
