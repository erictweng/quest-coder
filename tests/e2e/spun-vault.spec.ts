import { expect, test, openMap, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

/** V2: the Spun Vault pack is gradable (lockpick budgets, the two-chest trap) but stays hidden until V4 releases it. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));
const VAULT = vault.slug as string;

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function run(page: Page, packSlug: string, challengeId: string, source: string, mode: "run" | "submit" = "submit") {
  const response = await page.request.post("/api/run", { data: { source, packSlug, challengeId, mode } });
  return { status: response.status(), body: await response.json() };
}

test("the vault is locked until Old Bramblehorn falls, then each quest is graded with lockpicks", async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, "Vault Ranger");
  const [ledger, seam, stretch] = vault.quests;

  // Locked in the campaign = practice (addendum 1): graded for real, nothing credited.
  const locked = await run(page, VAULT, ledger.id, ledger.solution.code);
  expect(locked.status).toBe(200);
  expect([locked.body.passed, locked.body.practice]).toEqual([true, true]);
  expect((await (await page.request.get("/api/progress")).json()).progress.cleared[ledger.id]).toBeFalsy();

  for (const item of [...forest.quests, forest.boss]) {
    expect((await run(page, forest.slug, item.id, item.solution.code)).body.passed).toBe(true);
  }

  // A full scan of the 12-chest example runs out of lockpicks (10) before it reaches chest 10.
  const scan = await run(page, VAULT, ledger.id, "def find_chest(nums, target):\n    for i in range(len(nums)):\n        if nums[i] == target:\n            return i\n    return -1\n", "run");
  expect(scan.body.status).toBe("over_budget");
  const budget = scan.body.cases.find((c: { status: string }) => c.status === "over_budget").budget;
  expect(budget).toMatchObject({ unit: "array_open", limit: 10, exceeded: true });

  for (const item of [ledger, seam, stretch, vault.boss]) {
    const result = await run(page, VAULT, item.id, item.solution.code);
    expect(result.body.passed, item.id).toBe(true);
    expect(result.body.replay.input.structure).toBe("array");
  }
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared[vault.boss.id]).toBe(true);
  expect(progress.rewards.shards).toBe(2);
});

test("the Mimic King's two-chest trap catches a strict comparison", async ({ page }) => {
  await signIn(page, "Trap Ranger");
  for (const item of [...forest.quests, forest.boss]) await run(page, forest.slug, item.id, item.solution.code);
  for (const item of vault.quests) await run(page, VAULT, item.id, item.solution.code);
  const strict = vault.boss.solution.code.replace("if nums[lo] <= nums[mid]:", "if nums[lo] < nums[mid]:");
  const result = await run(page, VAULT, vault.boss.id, strict, "run");
  expect(result.body.passed).toBe(false);
  expect(result.body.cases.find((c: { caseId: string }) => c.caseId === "boss-two-trap").status).toBe("wrong_answer");
});

test("the vault stays under the fog on the map and Campaigns until Old Bramblehorn falls; Quests lists it as practice meanwhile", async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, "Fog Ranger");
  await page.getByRole("button", { name: "Campaigns" }).first().click();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Regions" })).not.toContainText("Spun Vault");
  await expect(page.getByRole("navigation", { name: "Regions" })).toContainText("??? Peaks");
  // Quests lists every question (practice mode, addendum 1): the Vault's are there, locked, practice only.
  await page.getByRole("button", { name: "Quests" }).first().click();
  await expect(page.getByRole("button", { name: "Practice: Quest 1: The keeper's ledger" })).toBeVisible();

  for (const item of [...forest.quests, forest.boss]) await run(page, forest.slug, item.id, item.solution.code);
  await page.reload();
  await expect(page.getByText("Signed in as").first()).toBeVisible();

  // Refresh stays on Quests now; open Home to inspect the map.
  await page.getByRole("button", { name: "Quest Coder home" }).first().click();
  await openMap(page);
  // Map: the vault's sign replaces "??? Peaks".
  await expect(page.getByRole("button", { name: /Binary Search: The Spun Vault/ })).toBeVisible();
  await expect(page.getByText("??? Peaks")).toHaveCount(0);
  await expect(page.getByText("Odo's Keep")).toBeVisible();

  await page.getByRole("button", { name: "Campaigns" }).first().click();
  const regions = page.getByRole("navigation", { name: "Regions" });
  await regions.getByRole("button", { name: /Spun Vault/ }).click();
  const detail = page.getByTestId("campaign-detail");
  await expect(detail).toContainText("The keeper's ledger");
  await expect(detail).toContainText("The Mimic King");
  await expect(regions).toContainText("Region 2");

  await page.getByRole("button", { name: "Quests" }).first().click();
  await expect(page.getByText("Quest 1: The keeper's ledger")).toBeVisible();
  await page.getByRole("button", { name: /Open Quest 1: The keeper's ledger|Quest 1: The keeper's ledger/ }).first().click();
  await expect(page.getByTestId("story-strip")).toBeVisible();
  await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByTestId("question-card")).toBeVisible();
});
