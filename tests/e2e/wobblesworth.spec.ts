import { expect, type Page, postRun, test } from "./fixtures";
import { readFileSync } from "node:fs";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// These tests clear earlier questlines through /api/run first. postRun waits out the per-player run limits
// (20 s of runner time a minute), which on a busy machine takes a few minutes.
test.describe.configure({ timeout: 240_000 });

/**
 * T4: Tutorial Island · Questline 2, Sir Wobblesworth Walks Home (preview pack): opens after the Dragon's boss, graded in
 * order, pays 80 XP / 27 Gold and no Shard, and returns pairs (x, y) the app shows as such.
 */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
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

async function clear(page: Page, pack: { slug: string; quests: Array<{ id: string; solution: { code: string } }>; boss: { id: string; solution: { code: string } } }) {
  for (const item of [...pack.quests, pack.boss]) expect((await run(page, pack.slug, item.id, item.solution.code)).body.passed, item.id).toBe(true);
}

test("Wobblesworth opens after the Dragon's boss, is graded in order and pays 80 XP / 27 Gold, no Shard", async ({ page }) => {
  await signIn(page, "Steady Friend");
  await expectPractice(page, wobble.slug, wobble.quests[0]);
  await clear(page, dragon);
  await expectPractice(page, wobble.slug, wobble.boss);
  expect((await run(page, wobble.slug, wobble.quests[0].id, wobble.quests[0].starterCode, "run")).body.passed).toBe(false);
  await clear(page, wobble);
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[wobble.boss.id]).toBe(true);
  expect(progress.rewards).toMatchObject({ xp: 60 + 80, gold: 20 + 27, shards: 0 });
});

test("checking only one axis fails Is He Home Yet?; the counting shortcut passes", async ({ page }) => {
  await signIn(page, "Half Checker");
  await clear(page, dragon);
  for (const item of wobble.quests) await run(page, wobble.slug, item.id, item.solution.code);
  const oneAxis = wobble.boss.solution.code.replace("return x == 0 and y == 0", "return x == 0");
  expect(oneAxis).not.toBe(wobble.boss.solution.code);
  const result = await run(page, wobble.slug, wobble.boss.id, oneAxis, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "home-turnips").status).toBe("wrong_answer");
  const counting = "def judge_circle(moves: str) -> bool:\n    return moves.count('U') == moves.count('D') and moves.count('L') == moves.count('R')\n";
  expect((await run(page, wobble.slug, wobble.boss.id, counting, "run")).body.passed).toBe(true);
});

test("fill-in quests mark their ✏️ lines; a pair answer runs in the editor; the boss opens with only the def line", async ({ page }) => {
  await signIn(page, "Map Reader");
  await clear(page, dragon);
  await page.goto(`/?quest=${wobble.quests[0].id}`);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(wobble.quests[0].starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "3");
  for (const item of wobble.quests.slice(0, 2)) await run(page, wobble.slug, item.id, item.solution.code);
  await page.goto(`/?quest=${wobble.quests[2].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "6,7,8,9");
  await editor.fill(wobble.quests[2].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  // Submit opens on its animation and the clear waits for it: skip to the rewards.
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 30_000 });
  await page.goto(`/?quest=${wobble.quests[3].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "2,3,12");
  await run(page, wobble.slug, wobble.quests[3].id, wobble.quests[3].solution.code);
  await page.goto(`/?quest=${wobble.boss.id}`);
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
  await expect(editor).toHaveValue(wobble.boss.starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
});
