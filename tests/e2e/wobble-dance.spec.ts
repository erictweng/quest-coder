import { expect, test, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

/**
 * Tutorial Island · Sir Wobblesworth: the Dance Card scene in the combat log. A preview of the example card before the
 * first Run, the real walk step by step (doormat passed mid-card, home at the end), "only x checked" on a failed Submit
 * drawn in the turnips, an early return flagged as "right only by luck", and Q2 counting on the card only.
 */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const wobble = JSON.parse(readFileSync("content/server/tutorial-island-wobblesworth.json", "utf8"));
const ONLY_X = wobble.boss.solution.code.replace("return x == 0 and y == 0", "return x == 0");
const EARLY = wobble.boss.solution.code.replace("    return x == 0 and y == 0\n", "        if x == 0 and y == 0:\n            return True\n    return False\n");

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function clearUpTo(page: Page, questCount: number) {
  // Wobblesworth opens after the Dragon's boss; its quests are graded in order.
  const items = [...dragon.quests.map((q: { id: string }) => ({ pack: dragon, q })), { pack: dragon, q: dragon.boss }, ...wobble.quests.slice(0, questCount).map((q: { id: string }) => ({ pack: wobble, q }))];
  for (const { pack, q } of items) {
    const response = await page.request.post("/api/run", { data: { source: q.solution.code, packSlug: pack.slug, challengeId: q.id, mode: "submit" } });
    expect((await response.json()).passed, q.id).toBe(true);
  }
}

async function openBoss(page: Page) {
  await page.goto(`/?quest=${wobble.boss.id}`);
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
}

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("the boss previews the example card, then walks it step by step home to the doormat", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Dance Watcher");
  await clearUpTo(page, 4);
  await openBoss(page);

  // Preview: the example card and him on his doormat, no answer given away.
  const preview = page.getByTestId("wobble-scene");
  await expect(preview).toHaveAttribute("data-kind", "preview");
  await expect(preview).toHaveAttribute("aria-label", /Example card: 8 steps, U U R D D L L R/);
  await expect(preview).not.toContainText(/True|False/);
  await expect(preview.getByTestId("dance-knight")).toHaveCount(1);

  await page.getByLabel("Python solution editor").fill(wobble.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });

  const scene = page.getByTestId("wobble-scene");
  await expect(scene).toHaveAttribute("data-kind", "start");
  const step = page.getByRole("button", { name: "Step ▶" });
  await step.click();
  await expect(scene.getByTestId("wobble-caption")).toHaveText(/^U: one step up\./);
  // The editor's replay line is the line that moved him (y = y + 1), not the loop header.
  await expect(page.getByTestId("editor-replay-status")).toContainText("line 5");
  for (let i = 0; i < 5; i += 1) await step.click();
  await expect(scene.getByTestId("wobble-caption")).toHaveText("L: on his doormat! But the card isn't finished: 2 more steps. Keep dancing.");
  await expect(scene).toHaveAttribute("aria-label", /^L: on his doormat! But the card isn't finished: 2 more steps\. Keep dancing\. Sir Wobblesworth is at 0, 0, on his doormat\./);
  await step.click();
  await step.click();
  await step.click();
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene.getByTestId("wobble-caption")).toHaveText("Card finished on his own doormat, (0, 0). return True.");
  await expect(scene.getByTestId("dance-turnips")).toHaveCount(0);
  await noSideScroll(page);
});

test("only x checked: the failed Submit replays RRDDLLU and he ends in the turnips, the caption says why", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Turnip Finder");
  await clearUpTo(page, 4);
  await openBoss(page);
  await page.getByLabel("Python solution editor").fill(ONLY_X);
  await page.getByRole("button", { name: "Submit Boss" }).click();
  await expect(page.getByTestId("submit-moment")).toContainText("Watch where it goes wrong", { timeout: 60_000 });
  await page.getByTestId("combat-log").getByRole("button", { name: "⏭ End" }).click();
  const scene = page.getByTestId("wobble-scene");
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene.getByTestId("wobble-caption")).toHaveText("Card finished at (0, -1), in the turnips. Your code said True: it only checked x == 0, but y is -1.");
  await expect(scene.getByTestId("dance-turnips")).toHaveCount(1);
  await noSideScroll(page);
});

test("returning the moment he touches the doormat passes the Run, but is flagged as right only by luck", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Lucky Dancer");
  await clearUpTo(page, 4);
  await openBoss(page);
  await page.getByLabel("Python solution editor").fill(EARLY);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
  await page.getByTestId("combat-log").getByRole("button", { name: "⏭ End" }).click();
  const scene = page.getByTestId("wobble-scene");
  await expect(scene.getByTestId("wobble-caption")).toContainText('Your code said True after step 6, with "LR" still on the card. Right only by luck');
  // The two unread steps are drawn dashed.
  await expect(scene.locator(".mq-wq-tile.is-unread")).toHaveCount(2);
});

test("Q2 counts on the card only: the L's it counted light up", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Left Counter");
  await clearUpTo(page, 1);
  await page.goto(`/?quest=${wobble.quests[1].id}`);
  const preview = page.getByTestId("wobble-scene");
  await expect(preview).toHaveAttribute("data-mode", "count");
  await expect(preview).toHaveAttribute("aria-label", /Example card: L U L L R\. Run your code to read it with him and count the L's/);
  await expect(preview.getByTestId("dance-grid")).toHaveCount(0);
  await page.getByLabel("Python solution editor").fill(wobble.quests[1].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
  await page.getByTestId("combat-log").getByRole("button", { name: "⏭ End" }).click();
  const scene = page.getByTestId("wobble-scene");
  await expect(scene.getByTestId("wobble-caption")).toHaveText("Card read: 3 L's. return 3.");
  await expect(scene.locator(".mq-wq-tile.is-lit")).toHaveCount(3);
  await noSideScroll(page);
});
