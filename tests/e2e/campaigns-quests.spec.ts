import { readdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";
import { CATEGORY_ORDER } from "../../lib/quest-list";

// The Quests table lists every visible quest: released regions plus the released Tutorial Island packs.
const packs = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")));
const ISLAND_QUESTS = packs.filter((p) => p.island && p.status !== "preview").reduce((n, p) => n + p.quests.length + 1, 0);
const FOREST = packs.find((p) => p.slug === "forest-of-patience-climbing-stairs");
const VAULT_QUESTS = packs.filter((p) => p.slug === "spun-vault-binary-search").reduce((n, p) => n + p.quests.length + 1, 0);
/** Hashbury's nine errands (released): 24 quests + 9 bosses. */
const HASHBURY_QUESTS = packs.filter((p) => p.hashbury && p.status !== "preview").reduce((n, p) => n + p.quests.length + 1, 0);
/** Problem sets (quests only, no boss), one pack per category. Counted from the packs, so importing more doesn't break this. */
const problemSets = packs.filter((p) => p.problemSet && p.status !== "preview");
const problemsIn = (category: string) => problemSets.filter((p) => p.problemSet.category === category).reduce((n, p) => n + p.quests.length, 0);
const PROBLEM_SET_QUESTS = problemSets.reduce((n, p) => n + p.quests.length, 0);
/** Categories the regions fill themselves; problem sets add theirs. */
const REGION_CATEGORIES = ["Arrays & Hashing", "1-D DP", "Binary Search", "Basics"];
const CATEGORIES = CATEGORY_ORDER.filter((c) => REGION_CATEGORIES.includes(c) || problemsIn(c) > 0);
const ALL_ROWS = 4 + VAULT_QUESTS + ISLAND_QUESTS + HASHBURY_QUESTS + PROBLEM_SET_QUESTS;

/** F3: Campaigns (every region, its questline) and Quests (one searchable, filterable table). */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const nav = (page: Page) => page.getByRole("navigation", { name: isPhone(page) ? "Main (phone)" : "Main", exact: true });

test("campaigns show the region, its questline in order, and lock reasons in words", async ({ page }) => {
  await signIn(page, "Campaign Ranger");
  await nav(page).getByRole("button", { name: "Campaigns" }).click();
  const detail = page.getByTestId("campaign-detail");
  await expect(detail.getByRole("heading", { name: "Forest of Patience" })).toBeVisible();
  await expect(detail).toContainText("0 of 4 cleared");
  await expect(detail).toContainText("300 XP · 100 Gold · 1 Shard");

  const trail = page.getByRole("list", { name: /Forest of Patience.*questline/ });
  await expect(trail.getByRole("listitem")).toHaveCount(4);
  await expect(trail.getByRole("listitem").nth(0)).toContainText("Not started");
  await expect(trail.getByRole("listitem").nth(1)).toContainText("Locked");
  await expect(trail.getByRole("listitem").nth(3)).toContainText("Locked: Clear all 3 quests to open the gate");
  await expect(trail.getByRole("button", { name: /Old Bramblehorn/ })).toHaveCount(0);

  // A fogged region says how to reveal it.
  const fog = page.getByRole("navigation", { name: "Regions" }).getByRole("button", { name: /\?\?\?/ }).first();
  await expect(fog).toHaveAttribute("aria-disabled", "true");
  await fog.press("Enter"); // Playwright won't click aria-disabled; keyboard still reaches it
  await expect(page.getByRole("status").filter({ hasText: "undiscovered" })).toContainText("Beat Old Bramblehorn");

  // The main button starts the next quest.
  await detail.getByRole("button", { name: /Start: Pip's Nests/ }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(page.getByTestId("solve-hud")).toContainText("Quest 1: Pip's Nests");
});

test("View on map flies home and opens the region's card", async ({ page }) => {
  await signIn(page, "Atlas Ranger");
  await nav(page).getByRole("button", { name: "Campaigns" }).click();
  await page.getByRole("button", { name: "View on map" }).click();
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
  await expect(page.getByTestId("map-card")).toContainText("Forest of Patience");
});

test("the quest table searches and filters, and says when nothing matches", async ({ page }) => {
  await signIn(page, "Table Ranger");
  await nav(page).getByRole("button", { name: "Quests" }).click();
  await expect(page.getByRole("heading", { name: "All quests" })).toBeVisible();
  const table = page.getByRole("table");
  const rows = table.locator("tbody tr:not(.mq-qtable__empty)");
  // Every released region is listed (practice mode, addendum 1): the Forest's 4, the Spun Vault's 4 as practice, the
  // island, Hashbury's 33 and the problem sets.
  expect(problemsIn("Graphs")).toBeGreaterThan(0);
  await expect(rows).toHaveCount(ALL_ROWS);
  await expect(page.getByTestId("quest-summary")).toContainText(`0 of ${ALL_ROWS} cleared`);
  // The checks below are about the Forest's four quests.
  const region = page.getByLabel("Region");
  await region.selectOption(FOREST.slug);
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("Locked");
  await expect(rows.nth(1)).toContainText("Locked on the map until Pip's Nests is cleared · practice only, no rewards");
  await expect(rows.nth(1).getByRole("button", { name: "Practice: Quest 2: Ulla's Lantern Moths" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search quests" }).fill("bramble");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Old Bramblehorn");

  await page.getByRole("searchbox", { name: "Search quests" }).fill("");
  await page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Cleared" }).click();
  await expect(page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Cleared" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(0);
  await expect(table).toContainText("No quests match.");
  await table.getByRole("button", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(ALL_ROWS);

  // Category: options in the approved order; it narrows on its own and together with Region, and lives in the address.
  const category = page.getByLabel("Category");
  await expect(category.locator("option")).toHaveText(["All", ...CATEGORIES]);
  await category.selectOption({ label: "1-D DP" });
  await expect(rows).toHaveCount(4 + problemsIn("1-D DP"));
  await expect(page).toHaveURL(/\/quests\?category=1-d-dp$/);
  await category.selectOption({ label: "Arrays & Hashing" });
  await expect(rows).toHaveCount(HASHBURY_QUESTS + problemsIn("Arrays & Hashing"));
  await category.selectOption({ label: "Binary Search" });
  await expect(rows).toHaveCount(VAULT_QUESTS + problemsIn("Binary Search"));
  await category.selectOption({ label: "Basics" });
  await expect(rows).toHaveCount(ISLAND_QUESTS);
  await category.selectOption({ label: "Graphs" });
  await expect(rows).toHaveCount(problemsIn("Graphs"));
  await expect(rows.first()).toContainText("Problem set");
  await page.reload();
  await expect(page.getByLabel("Category")).toHaveValue("graphs");
  await expect(rows).toHaveCount(problemsIn("Graphs"));
  await page.getByLabel("Category").selectOption("all");
  await expect(rows).toHaveCount(ALL_ROWS);
  await region.selectOption(FOREST.slug);
  await expect(rows).toHaveCount(4);

  await page.getByLabel("Difficulty").selectOption("3");
  await expect(rows).toHaveCount(2);

  await page.getByLabel("Difficulty").selectOption("all");
  await rows.first().getByRole("button", { name: "Start: Quest 1: Pip's Nests" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
});
