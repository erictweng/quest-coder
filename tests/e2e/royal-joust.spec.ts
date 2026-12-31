import { expect, test, type Page } from "@playwright/test";
import { openMap, postRun, storiesSeen } from "./fixtures";
import { readdirSync, readFileSync } from "node:fs";

// Not about stories: quests open straight on the editor.
test.beforeEach(({ context }) => context.addInitScript(storiesSeen));

// These tests clear earlier questlines through /api/run first. postRun waits out the per-player run limits
// (20 s of runner time a minute), which on a busy machine takes a few minutes.
test.describe.configure({ timeout: 240_000 });

/** Submit opens on its animation and the rewards wait for it: skip straight to them. */
async function skipToRewards(page: Page) {
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
}


/**
 * T2: Tutorial Island · Questline 4, the Royal Joust, ships as a preview pack: gradable through the API and
 * /?quest=<id>, hidden from lists unless /?preview=island is on.
 */
const joust = JSON.parse(readFileSync("content/server/tutorial-island-royal-joust.json", "utf8"));
const JOUST = joust.slug as string;
// Questline 4 opens after the island's earlier questlines (every island questline with a lower order).
const earlier = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")))
  .filter((p) => p.island?.kind === "questline" && p.island.order < 4).sort((a, b) => a.island.order - b.island.order);
// The map shows one stop per island pack: every questline and every optional side boss.
const islandPacks = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")))
  .filter((p) => p.island?.kind === "questline" || p.island?.kind === "side").length;

async function clearEarlierQuestlines(page: Page) {
  for (const pack of earlier) {
    for (const item of [...pack.quests, pack.boss]) {
      const response = await postRun(page.request, { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
      expect((await response.json()).passed, item.id).toBe(true);
    }
  }
}

async function signIn(page: Page, name: string, path = "/") {
  await page.goto(path);
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function run(page: Page, challengeId: string, source: string, mode: "run" | "submit" = "submit") {
  const response = await postRun(page.request, { data: { source, packSlug: JOUST, challengeId, mode } });
  return { status: response.status(), body: await response.json() };
}

/**
 * Locked in the campaign = practice (Hashbury addendum 1): the Submit is graded for real (passes), but the server
 * answers `practice: true` with the unmet requirements and `reward: null`, and progress reads back unchanged.
 */
async function expectPractice(page: Page, item: { id: string; solution: { code: string }; unlock?: { requiresQuestIds?: string[] } }) {
  const before = (await (await page.request.get("/api/progress")).json()).progress;
  const result = await run(page, item.id, item.solution.code);
  expect(result.status, item.id).toBe(200);
  expect(result.body, item.id).toMatchObject({ passed: true, practice: true, reward: null });
  const missing = (item.unlock?.requiresQuestIds ?? []).filter((id) => !before.cleared[id]);
  expect(missing.length, item.id).toBeGreaterThan(0);
  expect(result.body.missing, item.id).toEqual(missing);
  const after = (await (await page.request.get("/api/progress")).json()).progress;
  expect(after.cleared, item.id).toEqual(before.cleared);
  expect(after.rewards, item.id).toEqual(before.rewards);
}

test("the Joust questline is graded in order and its boss pays the island's only Shard", async ({ page }) => {
  await signIn(page, "Herald Recruit");
  await expectPractice(page, joust.quests[0]);
  await clearEarlierQuestlines(page);
  await expectPractice(page, joust.boss);
  // Fill-in starter code fails until the ✏️ line is written.
  const untouched = await run(page, joust.quests[0].id, joust.quests[0].starterCode, "run");
  expect(untouched.body.passed).toBe(false);
  for (const item of [...joust.quests, joust.boss]) {
    const result = await run(page, item.id, item.solution.code);
    expect(result.body.passed, item.id).toBe(true);
  }
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[joust.boss.id]).toBe(true);
  expect(progress.rewards).toMatchObject({ xp: earlier.reduce((sum, p) => sum + p.rewards.questline.xp, 0) + 120, gold: earlier.reduce((sum, p) => sum + p.rewards.questline.gold, 0) + 40, shards: 1 });
});

// Hard-coded examples failing Submit needs the real hidden cases: runner/tests/test_royal_joust.py covers it (the e2e
// runner uses the public-only CI fixture).
test("a wrong-order combo fails the Grand Tournament", async ({ page }) => {
  await signIn(page, "Sloppy Herald");
  await clearEarlierQuestlines(page);
  for (const item of joust.quests) await run(page, item.id, item.solution.code);
  const wrongOrder = joust.boss.solution.code.replace("scroll[-1] + scroll[-2]", "scroll[0] + scroll[1]");
  const result = await run(page, joust.boss.id, wrongOrder, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "tournament-day").status).toBe("wrong_answer");
});

test("a fill-in quest opens with its ✏️ line marked in blue; the boss opens with only the def line", async ({ page }) => {
  await signIn(page, "Quill Owner");
  await clearEarlierQuestlines(page);
  await page.goto(`/?quest=${joust.quests[0].id}`);
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toHaveValue(joust.quests[0].starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "3");
  // Writing the line removes its bar.
  await editor.fill(joust.quests[0].solution.code);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible({ timeout: 30_000 });

  await page.goto(`/?quest=${joust.quests[4].id}`);
  await expect(page.getByTestId("editor-todo-lines")).toHaveAttribute("data-lines", "3,4");
  await page.goto(`/?quest=${joust.boss.id}`);
  await expect(editor).toHaveValue(joust.boss.starterCode);
  await expect(page.getByTestId("editor-todo-lines")).toHaveCount(0);
});

test("preview mode: a new player chooses Tutorial Island and lands on its first questline in Campaigns", async ({ page }) => {
  await signIn(page, "Brand New Herald", "/?preview=island");
  const choice = page.getByTestId("start-choice");
  await expect(choice).toBeVisible();
  await expect(choice.getByRole("button", { name: /Tutorial Island/ })).toBeFocused();
  await expect(choice.getByRole("button", { name: "Jump right in" })).toBeVisible();
  await choice.getByRole("button", { name: /Tutorial Island/ }).click();
  await expect(choice).toHaveCount(0);
  const island = page.getByTestId("campaigns-island");
  await expect(island).toContainText("Recommended for beginners");
  await expect(island.getByRole("button", { name: /The Picky Dragon/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("campaign-detail")).toContainText("Questline 1");
  await expect(island.getByRole("button", { name: /The Royal Joust Scorekeeper/ })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.startChoice).toBe("island");
  // The Forest is still right there.
  await expect(page.getByRole("navigation", { name: "Regions" }).getByRole("button", { name: /Forest of Patience/ })).toBeVisible();

  // Map: the island has its own sign, apart from the regions.
  await page.getByRole("button", { name: "Quest Coder home" }).first().click();
  await openMap(page);
  await expect(page.getByRole("button", { name: /Tutorial Island\s*Recommended for beginners/ })).toBeAttached();
  await expect(page.getByTestId("island-stop")).toHaveCount(islandPacks);
  await page.reload();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  await expect(page.getByTestId("start-choice")).toHaveCount(0);
});

test("preview mode: Jump right in stays on the map; existing players are never asked", async ({ page, browser }) => {
  await signIn(page, "Eager Knight", "/?preview=island");
  await page.getByTestId("start-choice").getByRole("button", { name: "Jump right in" }).click();
  await expect(page.getByTestId("start-choice")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Town hub" })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.startChoice).toBe("forest");

  const veteran = await (await browser.newContext()).newPage();
  await signIn(veteran, "Old Hand");
  const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
  await postRun(veteran.request, { data: { source: forest.quests[0].solution.code, packSlug: forest.slug, challengeId: forest.quests[0].id, mode: "submit" } });
  await veteran.goto("/?preview=island");
  await expect(veteran.getByText("Signed in as").first()).toBeVisible();
  await openMap(veteran);
  await expect(veteran.getByRole("button", { name: /Tutorial Island\s*Recommended for beginners/ })).toBeAttached();
  await expect(veteran.getByTestId("start-choice")).toHaveCount(0);
});
