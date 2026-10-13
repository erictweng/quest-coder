import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { postRun } from "./fixtures";

// These tests clear earlier questlines through /api/run first. postRun waits out the per-player run limits
// (20 s of runner time a minute), which on a busy machine takes a few minutes.
test.describe.configure({ timeout: 240_000 });

/**
 * T4: Tutorial Island · Questline 1, the Picky Dragon (preview pack): graded in order, opens the island, its boss pays
 * no Shard, and Questline 4 (the Joust) waits for its boss.
 */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const joust = JSON.parse(readFileSync("content/server/tutorial-island-royal-joust.json", "utf8"));
const wobble = JSON.parse(readFileSync("content/server/tutorial-island-wobblesworth.json", "utf8"));

async function signIn(page: Page, name: string, path = "/") {
  await page.goto(path);
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function run(page: Page, packSlug: string, challengeId: string, source: string, mode: "run" | "submit" = "submit") {
  const response = await postRun(page.request, { data: { source, packSlug, challengeId, mode } });
  return { status: response.status(), body: await response.json() };
}

/**
 * Locked in the campaign = practice (Hashbury addendum 1): the Submit is graded for real (passes), but the server
 * answers `practice: true` with the unmet requirements and `reward: null`, and progress reads back unchanged.
 */
async function expectPractice(page: Page, packSlug: string, item: { id: string; solution: { code: string }; unlock?: { requiresQuestIds?: string[] } }) {
  const before = (await (await page.request.get("/api/progress")).json()).progress;
  const result = await run(page, packSlug, item.id, item.solution.code);
  expect(result.status, item.id).toBe(200);
  expect(result.body, item.id).toMatchObject({ passed: true, practice: true, reward: null });
  const missing = (item.unlock?.requiresQuestIds ?? []).filter((id) => !before.cleared[id]);
  expect(missing.length, item.id).toBeGreaterThan(0);
  expect(result.body.missing, item.id).toEqual(missing);
  const after = (await (await page.request.get("/api/progress")).json()).progress;
  expect(after.cleared, item.id).toEqual(before.cleared);
  expect(after.rewards, item.id).toEqual(before.rewards);
}

test("the Dragon questline is graded in order, pays 60 XP / 20 Gold and no Shard, then opens Questline 2", async ({ page }) => {
  await signIn(page, "Dragon Counter");
  // Questline 1 is open from the start; its boss and Questline 4 are not (locked = practice: graded, nothing earned).
  await expectPractice(page, dragon.slug, dragon.boss);
  await expectPractice(page, joust.slug, joust.quests[0]);
  const untouched = await run(page, dragon.slug, dragon.quests[0].id, dragon.quests[0].starterCode, "run");
  expect(untouched.body.passed).toBe(false);
  for (const item of [...dragon.quests, dragon.boss]) {
    const result = await run(page, dragon.slug, item.id, item.solution.code);
    expect(result.body.passed, item.id).toBe(true);
  }
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[dragon.boss.id]).toBe(true);
  expect(progress.rewards).toMatchObject({ xp: 60, gold: 20, shards: 0 });
  expect((await run(page, wobble.slug, wobble.quests[0].id, wobble.quests[0].solution.code)).body.passed).toBe(true);
  await expectPractice(page, joust.slug, joust.quests[0]);
});

test("a count that never restarts per chest fails The Big Pick", async ({ page }) => {
  await signIn(page, "Lazy Counter");
  for (const item of dragon.quests) await run(page, dragon.slug, item.id, item.solution.code);
  const noReset = dragon.boss.solution.code.replace("    richest = 0\n    for chest in accounts:\n        total = 0\n", "    richest = 0\n    total = 0\n    for chest in accounts:\n");
  expect(noReset).not.toBe(dragon.boss.solution.code);
  const result = await run(page, dragon.slug, dragon.boss.id, noReset, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "pick-queue").status).toBe("wrong_answer");
});

test("fill-in quests mark their ✏️ lines in blue; the boss opens with only the def line; the replay is the queue", async ({ page }) => {
  await signIn(page, "Claw Counter");
  await page.goto(`/?quest=${dragon.quests[0].id}`);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(dragon.quests[0].starterCode);
  // First entry now visits the dock before the local quest story. Dismiss both through real controls.
  await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
  await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "3");
  await editor.fill(dragon.quests[0].solution.code);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
  await page.getByRole("button", { name: "Submit all" }).click();
  // Submit opens on its animation and the clear waits for it: skip to the rewards.
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 30_000 });

  for (const item of dragon.quests.slice(1)) await run(page, dragon.slug, item.id, item.solution.code);
  await page.goto(`/?quest=${dragon.quests[2].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "4,5");
  await page.goto(`/?quest=${dragon.quests[3].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "5,6");
  await page.goto(`/?quest=${dragon.boss.id}`);
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
  await expect(editor).toHaveValue(dragon.boss.starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
  await editor.fill(dragon.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByRole("button", { name: "View Animation" })).toBeVisible({ timeout: 60_000 });
});

test("preview mode: the island shows Questline 1 first and the Joust as Questline 4", async ({ page }) => {
  await signIn(page, "Island Scout", "/?preview=island");
  await page.getByTestId("start-choice").getByRole("button", { name: /Tutorial Island/ }).click();
  const island = page.getByTestId("campaigns-island");
  await expect(island.getByRole("button", { name: /The Picky Dragon/ })).toBeVisible();
  await expect(island.getByRole("button", { name: /The Royal Joust Scorekeeper/ })).toBeVisible();
  const names = await island.getByRole("button").evaluateAll((els) => els.map((el) => `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`));
  const dragonAt = names.findIndex((n) => n.includes("The Picky Dragon"));
  const joustAt = names.findIndex((n) => n.includes("The Royal Joust Scorekeeper"));
  expect(dragonAt).toBeGreaterThanOrEqual(0);
  expect(joustAt).toBeGreaterThan(dragonAt);
  await expect(page.getByTestId("campaign-detail")).toContainText("The Picky Dragon");
});
