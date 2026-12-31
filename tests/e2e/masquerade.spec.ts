import { expect, type Page, postRun, test } from "./fixtures";
import { readFileSync } from "node:fs";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// These tests clear earlier questlines through /api/run first. postRun waits out the per-player run limits
// (20 s of runner time a minute), which on a busy machine takes a few minutes.
test.describe.configure({ timeout: 240_000 });

/**
 * T4: Tutorial Island · Questline 3, The Masquerade Ball (preview pack): opens after Sir Wobblesworth's boss, graded in
 * order, pays 100 XP / 33 Gold and no Shard, returns dictionaries and lists the app grades as such, and opens the Joust.
 */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const wobble = JSON.parse(readFileSync("content/server/tutorial-island-wobblesworth.json", "utf8"));
const masq = JSON.parse(readFileSync("content/server/tutorial-island-masquerade.json", "utf8"));
const joust = JSON.parse(readFileSync("content/server/tutorial-island-royal-joust.json", "utf8"));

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

type Pack = { slug: string; quests: Array<{ id: string; solution: { code: string } }>; boss: { id: string; solution: { code: string } } };
async function clear(page: Page, pack: Pack) {
  for (const item of [...pack.quests, pack.boss]) expect((await run(page, pack.slug, item.id, item.solution.code)).body.passed, item.id).toBe(true);
}

test("the Masquerade opens after Wobblesworth's boss, is graded in order, pays 100 XP / 33 Gold, no Shard, then opens the Joust", async ({ page }) => {
  await signIn(page, "Featherwhistle Herald");
  await clear(page, dragon);
  await expectPractice(page, masq.slug, masq.quests[0]);
  await clear(page, wobble);
  await expectPractice(page, masq.slug, masq.boss);
  expect((await run(page, masq.slug, masq.quests[0].id, masq.quests[0].starterCode, "run")).body.passed).toBe(false);
  await clear(page, masq);
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[masq.boss.id]).toBe(true);
  expect(progress.rewards).toMatchObject({ xp: 60 + 80 + 100, gold: 20 + 27 + 33, shards: 0 });
  expect((await run(page, joust.slug, joust.quests[0].id, joust.quests[0].solution.code)).body.passed).toBe(true);
});

test("looking only ahead of each guest fails The Prize of Originality; a tally book in any style passes", async ({ page }) => {
  await signIn(page, "Short Sighted");
  await clear(page, dragon);
  await clear(page, wobble);
  for (const item of masq.quests) await run(page, masq.slug, item.id, item.solution.code);
  const ahead = "def first_uniq_char(s: str) -> int:\n    for i in range(len(s)):\n        if s[i] not in s[i + 1:]:\n            return i\n    return -1\n";
  const result = await run(page, masq.slug, masq.boss.id, ahead, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "prize-pairs").status).toBe("wrong_answer");
  const getStyle = "def first_uniq_char(s: str) -> int:\n    book = {}\n    for mask in s:\n        book[mask] = book.get(mask, 0) + 1\n    for i, mask in enumerate(s):\n        if book[mask] == 1:\n            return i\n    return -1\n";
  expect((await run(page, masq.slug, masq.boss.id, getStyle, "run")).body.passed).toBe(true);
  // The tally book quest grades a dictionary whatever order the masks were written in.
  const reordered = "def tally(guests):\n    book = {}\n    for mask in reversed(guests):\n        book[mask] = book.get(mask, 0) + 1\n    return book\n";
  expect((await run(page, masq.slug, masq.quests[2].id, reordered, "run")).body.passed).toBe(true);
});

test("fill-in quests mark their ✏️ lines; Quest 5 comes with the tally book written; the boss opens with only the def line", async ({ page }) => {
  await signIn(page, "Mask Maker");
  await clear(page, dragon);
  await clear(page, wobble);
  await page.goto(`/?quest=${masq.quests[0].id}`);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(masq.quests[0].starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "4,5");
  await editor.fill(masq.quests[0].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  // Submit opens on its animation and the clear waits for it: skip to the rewards.
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 30_000 });
  for (const item of masq.quests.slice(1, 4)) await run(page, masq.slug, item.id, item.solution.code);
  await page.goto(`/?quest=${masq.quests[4].id}`);
  await expect(editor).toHaveValue(masq.quests[4].starterCode);
  await expect(editor).toHaveValue(/def tally\(guests: str\)/);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "16,17");
  await run(page, masq.slug, masq.quests[4].id, masq.quests[4].solution.code);
  await page.goto(`/?quest=${masq.boss.id}`);
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
  await expect(editor).toHaveValue(masq.boss.starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
});
