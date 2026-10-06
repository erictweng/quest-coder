import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** V3: the Spun Vault wheel in the combat log — a preview before running, the replay after. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));

async function openVaultBoss(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  const clear = (item: { id: string; solution: { code: string } }, packSlug: string) =>
    page.request.post("/api/run", { data: { source: item.solution.code, packSlug, challengeId: item.id, mode: "submit" } });
  for (const item of [...forest.quests, forest.boss]) await clear(item, forest.slug);
  for (const item of vault.quests) await clear(item, vault.slug);
  // Preview regions open only from a direct link.
  await page.goto(`/?quest=${vault.boss.id}`);
  await expect(page.getByRole("heading", { name: vault.boss.title })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
}

test("before running, the combat log shows the example vault with every lid closed", async ({ page }) => {
  test.setTimeout(60_000);
  await openVaultBoss(page, "Wheel Preview");
  const wheel = page.getByTestId("vault-wheel");
  await expect(wheel).toHaveAttribute("data-mode", "preview");
  await expect(wheel.getByRole("img")).toHaveAttribute("aria-label", "Vault of 12 chests, all closed. Find #18. 10 lockpicks.");
  await expect(wheel).toContainText("10 of 10 lockpicks left");
  await expect(wheel.locator("[data-open]")).toHaveCount(0);
  await expect(wheel.locator("[data-lantern]")).toHaveCount(0);
});

test("the replay walks the wheel: lanterns, opened chests, chalk, and the returned chest", async ({ page }) => {
  test.setTimeout(60_000);
  await openVaultBoss(page, "Wheel Replay");
  await page.getByLabel("Python solution editor").fill(vault.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click();
  const wheel = page.getByTestId("vault-wheel");
  await expect(wheel).toHaveAttribute("data-mode", "replay");

  // Step until the first halving: lo moves past mid and the left half is chalked.
  const label = wheel.getByRole("img");
  const step = page.getByRole("button", { name: "Step ▶" });
  for (let i = 0; i < 60 && !/lo 6/.test((await label.getAttribute("aria-label")) ?? ""); i += 1) await step.click();
  await expect(label).toHaveAttribute("aria-label", /lo 6, mid 5, hi 11|lo 6, mid 8, hi 11/);
  await expect(wheel.locator("[data-chalked]")).toHaveCount(6);
  await expect(wheel.locator('[data-chest="5"][data-open]')).toHaveCount(1);
  await expect(wheel.getByTestId("wheel-range")).toBeVisible();

  await page.getByRole("button", { name: "⏭ End" }).click();
  await expect(label).toHaveAttribute("aria-label", /7 of 10 lockpicks used\. 1 still possible\. Returned chest 9\./);
  await expect(wheel).toContainText("3 of 10 lockpicks left");
  await expect(wheel.locator('[data-lantern="lo mid hi"]')).toHaveCount(1);

  const results = await new AxeBuilder({ page }).include('[data-testid="combat-log"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("Quest 3 previews with its 3 lockpicks; unknown quest links are ignored", async ({ page }) => {
  test.setTimeout(60_000);
  await openVaultBoss(page, "Wheel Stretch");
  await page.goto(`/?quest=${vault.quests[2].id}`);
  await expect(page.getByTestId("vault-wheel")).toContainText("3 of 3 lockpicks left");
  await page.goto("/?quest=not-a-quest");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("vault-wheel")).toHaveCount(0);
});
