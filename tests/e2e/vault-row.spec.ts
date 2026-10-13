import AxeBuilder from "@axe-core/playwright";
import { clearHashbury, expect, type Locator, type Page, postRun, test } from "./fixtures";
import { readFileSync } from "node:fs";

/** The Spun Vault as a row of chests in the combat log: a preview before running, the replay after. */
const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));

async function openVaultBoss(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  const clear = async (item: { id: string; solution: { code: string } }, packSlug: string) => {
    // After clearHashbury the 30-a-minute run limit is nearly spent: wait out a 429 so every Vault quest really clears.
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = await postRun(page.request, { data: { source: item.solution.code, packSlug, challengeId: item.id, mode: "submit" } });
      if (r.status() !== 429) return r;
      await page.waitForTimeout(Math.min(60, Number(r.headers()["retry-after"] ?? 5)) * 1000);
    }
    throw new Error(`rate limit remained for ${item.id}`);
  };
  await clearHashbury(page); // the Hashbury finale opens the Vault
  for (const item of vault.quests) await clear(item, vault.slug);
  await page.goto(`/?quest=${vault.boss.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(page.getByTestId("story-strip")).toBeVisible();
  await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByTestId("question-card")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/quest/${vault.boss.id}$`));
}

/** True when the element sits inside the row's visible (scrolled) window. */
async function inView(row: Locator, chest: Locator) {
  const [box, el] = await Promise.all([row.locator(".mq-vault__track").boundingBox(), chest.boundingBox()]);
  return Boolean(box && el && el.x >= box.x - 1 && el.x + el.width <= box.x + box.width + 1);
}

test("before running, the shared question is visible and illustration is opt-in; actual replay is absent", async ({ page }) => {
  test.setTimeout(240_000);
  await openVaultBoss(page, "Row Preview");
  await expect(page.getByTestId("question-card")).toContainText("position");
  await expect(page.getByTestId("vault-row")).toHaveCount(0);
  await expect(page.getByTestId("spun-vault-scene")).not.toBeVisible();
  await page.getByText("Story and illustrated rules", { exact: true }).click({ position: { x: 24, y: 10 } });
  const scene = page.getByTestId("spun-vault-scene");
  await expect(scene).toBeVisible();
  await expect(scene.locator('[data-vault-chest][data-open="true"]')).toHaveCount(0);
  await expect(scene.locator("[data-vault-position]")).toHaveText(["0", "1"]);
});

test("the replay walks the row: lanterns stay in view, chests open, chalk, the seam once revealed, the returned chest", async ({ page }) => {
  test.setTimeout(270_000);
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
  test.setTimeout(240_000);
  await openVaultBoss(page, "Row Stretch");
  await page.goto(`/?quest=${vault.quests[2].id}`);
  await expect(page.getByTestId("story-strip")).toBeVisible();
  await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByText("Story and illustrated rules", { exact: true }).click({ position: { x: 24, y: 10 } });
  await expect(page.getByTestId("spun-vault-scene").locator("[data-spent]")).toHaveText("0");
  await expect(page.getByTestId("spun-vault-scene")).toContainText("/ 3");
  await page.goto("/?quest=not-a-quest");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("vault-row")).toHaveCount(0);
});