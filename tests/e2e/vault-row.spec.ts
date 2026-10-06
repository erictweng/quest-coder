import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** The Spun Vault as a row of chests in the combat log: a preview before running, the replay after. */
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
  await page.goto(`/?quest=${vault.boss.id}`);
  await expect(page.getByRole("heading", { name: vault.boss.title })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
}

/** True when the element sits inside the row's visible (scrolled) window. */
async function inView(row: Locator, chest: Locator) {
  const [box, el] = await Promise.all([row.locator(".mq-vault__track").boundingBox(), chest.boundingBox()]);
  return Boolean(box && el && el.x >= box.x - 1 && el.x + el.width <= box.x + box.width + 1);
}

test("before running, the combat log shows the example vault with every lid closed", async ({ page }) => {
  test.setTimeout(60_000);
  await openVaultBoss(page, "Row Preview");
  const row = page.getByTestId("vault-row");
  await expect(row).toHaveAttribute("data-mode", "preview");
  await expect(row.getByRole("img")).toHaveAttribute("aria-label", "Vault of 12 chests, all closed. Find #18. 10 lockpicks.");
  await expect(row).toContainText("10 of 10 lockpicks left");
  await expect(row.locator("[data-chest]")).toHaveCount(12);
  await expect(row.locator("[data-open]")).toHaveCount(0);
  await expect(row.locator("[data-lantern]")).toHaveCount(0);
  await expect(row.locator(".mq-vault__tag").first()).toHaveText("?");
  await expect(row.getByTestId("vault-seam")).toHaveCount(0);
});

test("the replay walks the row: lanterns stay in view, chests open, chalk, the seam once revealed, the returned chest", async ({ page }) => {
  test.setTimeout(90_000);
  await openVaultBoss(page, "Row Replay");
  await page.getByLabel("Python solution editor").fill(vault.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click();
  const row = page.getByTestId("vault-row");
  await expect(row).toHaveAttribute("data-mode", "replay");

  // Step until the first halving: lo moves past mid and the left half is chalked.
  const label = row.getByRole("img");
  const step = page.getByRole("button", { name: "Step ▶" });
  for (let i = 0; i < 60 && !/lo 6/.test((await label.getAttribute("aria-label")) ?? ""); i += 1) await step.click();
  await expect(label).toHaveAttribute("aria-label", /lo 6, mid 5, hi 11|lo 6, mid 8, hi 11/);
  await expect(row.locator("[data-chalked]")).toHaveCount(6);
  await expect(row.locator('[data-chest="5"][data-open]')).toHaveCount(1);
  await expect(row.locator('[data-chest="5"] .mq-vault__tag')).toHaveText("84");
  await expect(row.getByTestId("vault-range")).toHaveText("6");
  // Chests 6 and 7 aren't both open yet, so the seam stays hidden.
  await expect(row.getByTestId("vault-seam")).toHaveCount(0);
  // lo..hi fits, so the row scrolls to keep both lanterns in view.
  await expect.poll(() => inView(row, row.locator('[data-chest="6"]'))).toBe(true);
  await expect.poll(() => inView(row, row.locator('[data-chest="11"]'))).toBe(true);

  await page.getByRole("button", { name: "⏭ End" }).click();
  await expect(label).toHaveAttribute("aria-label", /7 of 10 lockpicks used\. 1 still possible\. Returned chest 9\./);
  await expect(row).toContainText("3 of 10 lockpicks left");
  await expect(row.locator('[data-lantern="lo mid hi"]')).toHaveCount(1);
  await expect(row.locator('[data-chest="9"][data-found]')).toHaveCount(1);
  await expect.poll(() => inView(row, row.locator('[data-chest="9"]'))).toBe(true);
  // Unopened chests never show their number.
  for (const index of await row.locator("[data-chest]:not([data-open])").evaluateAll((els) => els.map((el) => el.getAttribute("data-chest")))) {
    await expect(row.locator(`[data-chest="${index}"] .mq-vault__tag`)).toHaveText("?");
  }
  const seamOpen = await row.locator('[data-chest="6"][data-open]').count() + await row.locator('[data-chest="7"][data-open]').count();
  await expect(row.getByTestId("vault-seam")).toHaveCount(seamOpen === 2 ? 1 : 0);

  const results = await new AxeBuilder({ page }).include('[data-testid="combat-log"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("Quest 3 previews with its 3 lockpicks; unknown quest links are ignored", async ({ page }) => {
  test.setTimeout(60_000);
  await openVaultBoss(page, "Row Stretch");
  await page.goto(`/?quest=${vault.quests[2].id}`);
  await expect(page.getByTestId("vault-row")).toContainText("3 of 3 lockpicks left");
  await page.goto("/?quest=not-a-quest");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("vault-row")).toHaveCount(0);
});
