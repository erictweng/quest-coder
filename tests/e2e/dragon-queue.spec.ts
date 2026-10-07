import { expect, test, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

/** Marigold's Queue (the Picky Dragon's replay scene): preview before the first Run, then the real replay pouch by pouch. */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const NO_RESET = dragon.boss.solution.code.replace("    for chest in accounts:\n        total = 0\n", "    total = 0\n    for chest in accounts:\n");

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function closeIntro(page: Page) {
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
}

async function clearQuests(page: Page) {
  // The Picky Dragon is questline 1: open from the start; the boss needs its four quests.
  for (const item of dragon.quests) {
    const response = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: dragon.slug, challengeId: item.id, mode: "submit" } });
    expect((await response.json()).passed, item.id).toBe(true);
  }
}

async function runAndWatch(page: Page, code: string) {
  await page.getByLabel("Python solution editor").fill(code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
}

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("the boss previews the example queue, then counts it pouch by pouch; her eye moves only on MORE", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Queue Watcher");
  await clearQuests(page);
  await page.goto(`/?quest=${dragon.boss.id}`);
  await closeIntro(page);

  // Preview: the example's 4 chests, nothing counted, no answer given away.
  const preview = page.getByTestId("dragon-queue");
  await expect(preview).toHaveAttribute("data-kind", "preview");
  await expect(preview).toHaveAttribute("aria-label", /Example queue: 4 chests.*none counted yet/);
  await expect(preview.getByTestId("dq-row")).toHaveCount(4);
  await expect(preview).not.toContainText("9");
  await noSidewaysScroll(page);

  await runAndWatch(page, dragon.boss.solution.code);
  const scene = page.getByTestId("dragon-queue");
  await expect(scene).toHaveAttribute("data-kind", "start");
  const step = page.getByRole("button", { name: "Step ▶" });
  const kinds: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    await step.click();
    kinds.push((await scene.getAttribute("data-kind")) ?? "");
    if (i === 1) {
      await expect(page.getByTestId("dq-caption")).toHaveText("Pouch 2: 3 + 2 = 5.");
      await expect(page.getByTestId("editor-replay-status")).toContainText("line 6");
    }
    if (i === 11) {
      await expect(page.getByTestId("dq-caption")).toContainText("9 > 6! New richest. Marigold's eye slides to Wyn's chest.");
      await expect(scene.getByTestId("dq-row").nth(2).getByTestId("dq-eye")).toBeVisible();
      await expect(page.getByTestId("editor-replay-status")).toContainText("line 8");
    }
    if (i === 14) {
      await expect(page.getByTestId("dq-caption")).toContainText(`9 is not MORE than 9… "I'm loyal."`);
      await expect(scene.getByTestId("dq-row").nth(2).getByTestId("dq-eye")).toBeVisible();
      await expect(scene).toHaveAttribute("aria-label", /9 is not MORE than 9/);
    }
  }
  expect(kinds).toEqual(["pouch", "pouch", "pouch", "compare", "pouch", "pouch", "pouch", "compare", "pouch", "pouch", "pouch", "compare", "pouch", "pouch", "compare", "end"]);
  await expect(scene).toContainText("Marigold takes Wyn's chest: 9 coins.");
  await expect(scene.getByTestId("dq-total")).toHaveText(["6", "4", "9", "9"]);
  await noSidewaysScroll(page);
});

test("a total that's never reset is drawn carried over, and a failed Submit replays it in the same scene", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "Forgetful Counter");
  await clearQuests(page);
  await page.goto(`/?quest=${dragon.boss.id}`);
  await closeIntro(page);
  await runAndWatch(page, NO_RESET);
  const scene = page.getByTestId("dragon-queue");
  const step = page.getByRole("button", { name: "Step ▶" });
  for (let i = 0; i < 5; i += 1) await step.click();
  await expect(page.getByTestId("dq-caption")).toContainText("Old Tom steps up, but total still says 6 from before: 6 + 1 = 7. Your code never set it back to 0.");
  await expect(scene.getByTestId("dq-carry")).toHaveText("+6");
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene).toContainText("You told Marigold 28, but the richest chest holds 9.");
  await expect(scene.getByTestId("dq-total")).toHaveText(["6", "10", "19", "28"]);

  await page.getByRole("button", { name: "Submit Boss" }).click();
  await expect(page.getByTestId("submit-moment")).toContainText("Watch where it goes wrong", { timeout: 15_000 });
  await expect(page.getByTestId("dragon-queue")).toBeVisible();
  await page.getByTestId("combat-log").getByRole("button", { name: /Skip to end|End/ }).first().click();
  await expect(page.getByTestId("dragon-queue")).toHaveAttribute("data-kind", "end");
  await expect(page.getByTestId("dragon-queue")).toContainText("total never went back to 0");
});

test("mini quests reuse the scene: one chest, the eye over given totals, the whole queue with no eye; Quest 1 stays generic", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "Mini Counter");
  await clearQuests(page);
  const [q1, q2, q3, q4] = dragon.quests;

  await page.goto(`/?quest=${q2.id}`);
  await expect(page.getByTestId("dragon-queue")).toHaveAttribute("data-mode", "count");
  await runAndWatch(page, q2.solution.code);
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  await expect(page.getByTestId("dragon-queue")).toContainText("The chest holds 9 coins.");
  await expect(page.getByTestId("dq-row")).toHaveCount(1);

  await page.goto(`/?quest=${q3.id}`);
  await runAndWatch(page, q3.solution.code);
  const shiny = page.getByTestId("dragon-queue");
  await expect(shiny).toHaveAttribute("data-mode", "shiny");
  await page.getByRole("button", { name: "Step ▶" }).click();
  await page.getByRole("button", { name: "Step ▶" }).click();
  await expect(page.getByTestId("dq-caption")).toContainText("10 > 6! New richest.");
  await expect(shiny.getByTestId("dq-row").nth(1).getByTestId("dq-eye")).toBeVisible();

  await page.goto(`/?quest=${q4.id}`);
  await runAndWatch(page, q4.solution.code);
  const whole = page.getByTestId("dragon-queue");
  await expect(whole).toHaveAttribute("data-mode", "list");
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  await expect(whole).toContainText("Marigold reads the list: [6, 10].");
  await expect(whole.getByTestId("dq-eye")).toHaveCount(0);
  await noSidewaysScroll(page);

  await page.goto(`/?quest=${q1.id}`);
  await runAndWatch(page, q1.solution.code);
  await expect(page.getByTestId("replay-view")).toBeVisible();
  await expect(page.getByTestId("dragon-queue")).toHaveCount(0);
});
