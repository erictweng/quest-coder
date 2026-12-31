import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { postRun, storiesSeen } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.beforeEach(({ context }) => context.addInitScript(storiesSeen));

// These tests clear earlier questlines through /api/run first. postRun waits out the per-player run limits
// (20 s of runner time a minute), which on a busy machine takes a few minutes.
test.describe.configure({ timeout: 240_000 });

/**
 * T4: Tutorial Island · optional side boss, the Numerology Goblin (preview pack): opens after the Dragon's boss, is
 * graded in order, pays 80 XP / 27 Gold and no Shard, and isn't needed for the rest of the island.
 */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const wobble = JSON.parse(readFileSync("content/server/tutorial-island-wobblesworth.json", "utf8"));
const goblin = JSON.parse(readFileSync("content/server/tutorial-island-numerology-goblin.json", "utf8"));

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

async function clear(page: Page, pack: { slug: string; quests: Array<{ id: string; solution: { code: string } }>; boss: { id: string; solution: { code: string } } }) {
  for (const item of [...pack.quests, pack.boss]) expect((await run(page, pack.slug, item.id, item.solution.code)).body.passed, item.id).toBe(true);
}

test("the Goblin opens after the Dragon's boss, is graded in order and pays 80 XP / 27 Gold, no Shard", async ({ page }) => {
  await signIn(page, "Goblin Apprentice");
  await expectPractice(page, goblin.slug, goblin.quests[0]);
  await clear(page, dragon);
  await expectPractice(page, goblin.slug, goblin.boss);
  expect((await run(page, goblin.slug, goblin.quests[0].id, goblin.quests[0].starterCode, "run")).body.passed).toBe(false);
  // Optional: Questline 2 is open without it.
  expect((await run(page, wobble.slug, wobble.quests[0].id, wobble.quests[0].solution.code)).body.passed).toBe(true);
  await clear(page, goblin);
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[goblin.boss.id]).toBe(true);
  expect(progress.rewards).toMatchObject({ xp: 60 + wobble.quests[0].rewards.xp + 80, gold: 20 + wobble.quests[0].rewards.gold + 27, shards: 0 });
});

test("adding the digits only once fails The Shrinking Spell; Grizzle's secret needs its 0 guard", async ({ page }) => {
  await signIn(page, "Lazy Stirrer");
  await clear(page, dragon);
  for (const item of goblin.quests) await run(page, goblin.slug, item.id, item.solution.code);
  const once = goblin.boss.solution.code.replace("    while num >= 10:\n", "    if num >= 10:\n");
  expect(once).not.toBe(goblin.boss.solution.code);
  const result = await run(page, goblin.slug, goblin.boss.id, once, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "spell-38").status).toBe("wrong_answer");
  const unguarded = await run(page, goblin.slug, goblin.boss.id, "def add_digits(num: int) -> int:\n    return 1 + (num - 1) % 9\n", "run");
  expect(unguarded.body.cases.find((c: { caseId: string }) => c.caseId === "spell-zero").status).toBe("wrong_answer");
  const secret = "def add_digits(num: int) -> int:\n    return 0 if num == 0 else 1 + (num - 1) % 9\n";
  expect((await run(page, goblin.slug, goblin.boss.id, secret, "run")).body.passed).toBe(true);
});

test("fill-in quests mark their ✏️ lines; the stew is submitted from the editor; the boss opens with only the def line", async ({ page }) => {
  await signIn(page, "Cauldron Keeper");
  await clear(page, dragon);
  await page.goto(`/?quest=${goblin.quests[0].id}`);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(goblin.quests[0].starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "2");
  for (const item of goblin.quests.slice(0, 2)) await run(page, goblin.slug, item.id, item.solution.code);
  await page.goto(`/?quest=${goblin.quests[2].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "4,5");
  await editor.fill(goblin.quests[2].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  // Submit opens on its animation and the clear waits for it: skip to the rewards.
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 30_000 });
  await page.goto(`/?quest=${goblin.quests[4].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "6,7");
  for (const item of goblin.quests.slice(3)) await run(page, goblin.slug, item.id, item.solution.code);
  await page.goto(`/?quest=${goblin.boss.id}`);
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
  await expect(editor).toHaveValue(goblin.boss.starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
});

test("preview mode: Campaigns lists the Goblin as an optional side boss after the questlines", async ({ page }) => {
  await signIn(page, "Side Quester", "/?preview=island");
  await page.getByTestId("start-choice").getByRole("button", { name: /Tutorial Island/ }).click();
  const island = page.getByTestId("campaigns-island");
  const card = island.getByRole("button", { name: /The Numerology Goblin/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Optional side boss");
  const names = await island.getByRole("button").evaluateAll((els) => els.map((el) => `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`));
  expect(names.findIndex((n) => n.includes("The Numerology Goblin"))).toBeGreaterThan(names.findIndex((n) => n.includes("Sir Wobblesworth Walks Home")));
});
