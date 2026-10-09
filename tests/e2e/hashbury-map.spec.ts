import AxeBuilder from "@axe-core/playwright";
import { expect, openMap, test, type Page } from "./fixtures";

/** Hashbury (Region 1 · Arrays & Hashing) on the Home map: nine "coming soon" bosses laid out like a hash map. */

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  // Home is bulletin-first: the map opens only from its tab (closed, it is inert and nothing on it can be clicked).
  await openMap(page);
  await expect(page.getByRole("region", { name: "World map" })).toBeVisible();
}

const BOSSES: [string, string][] = [
  ["Bramble's Ticket Booth", "The Forged Tickets"], ["Fizzwick's Alchemy", "The Alchemist's Recipe"], ["Pennywhistle's Shop", "Exact Change"],
  ["Post Office", "The Scrambled Mail"], ["The Hungry Hog", "The Tavern Menu Board"], ["Pigeon Loft", "The One-Strip Pigeon"],
  ["The Gilded Ladle", "The Soup Without One Spice"], ["Queen's Garden", "The Queen's Flower Garden"], ["Old Ned's Ferry", "The Flooded Stepping Stones"]
];

test("Hashbury is Region 1 with nine locked coming-soon bosses; the Forest is a side quest", async ({ page }) => {
  await signIn(page, "Hash Ranger");
  await expect(page.getByRole("button", { name: "Hashbury Region 1 · Arrays & Hashing", exact: true })).toBeVisible();
  await expect(page.getByTestId("hashbury-stop")).toHaveCount(9);
  for (const [i, [building, title]] of BOSSES.entries()) {
    const n = i + 1;
    await expect(page.getByRole("button", { name: `Hashbury, Boss ${n}${n === 9 ? " (finale)" : ""}, ${building}: ${title}, coming soon`, exact: true })).toHaveCount(1);
  }
  // Locked by colour and a padlock, never by fading; no gold route while nothing is open.
  const opacities = await page.locator(".hb-node").evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
  expect(new Set(opacities)).toEqual(new Set(["1"]));
  await expect(page.locator(".hb-node--locked")).toHaveCount(9);
  await expect(page.getByTestId("hashbury-route")).toHaveCount(0);
  // The Forest of Patience: a side quest sign (not a region number), its first quest open.
  const forest = page.locator(".mq-hm-sign", { hasText: "Forest of Patience" });
  await expect(forest).toContainText("Side quest");
  await expect(forest).not.toContainText("Region 1");
  await expect(page.getByRole("button", { name: "Quest 1: Pip's Nests: available" })).toBeVisible();
  await expect(page.locator(".mq-hm-sign--fog", { hasText: "??? Fens" })).toHaveCount(1);
});

test("a boss card opens from its building, and Escape closes it and gives focus back", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Hog Ranger");
  const hog = page.getByRole("button", { name: /^Hashbury, Boss 5, The Hungry Hog/ });
  await hog.press("Enter");
  const card = page.getByRole("dialog", { name: "The Tavern Menu Board" });
  await expect(card).toBeVisible();
  // Focusing an off-screen stop moves the camera; the clipped viewport itself never scrolls.
  expect(await page.getByRole("application", { name: /^Map\./ }).evaluate((el) => el.scrollLeft + el.scrollTop)).toBe(0);
  await expect(hog).toBeInViewport();
  await expect(card).toContainText("Big Marta");
  await expect(card).toContainText("The Hungry Hog · Lane 4, No. 2 · Medium · Coming soon");
  await expect(card).toContainText("Quest 1 · Tally the Slips");
  await expect(card).toContainText("Boss · The Tavern Menu Board");
  await expect(card).toContainText("300 XP");
  await expect(card).toContainText("100 Gold");
  await expect(card).toContainText("1 Shard");
  await expect(card.getByRole("button", { name: "Coming soon" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Close map card" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(hog).toBeFocused();
  // The ✕ also closes it and returns focus.
  await hog.press("Enter");
  await page.getByRole("dialog", { name: "The Tavern Menu Board" }).getByRole("button", { name: "Close map card" }).click();
  await expect(page.getByTestId("hashbury-card")).toHaveCount(0);
  await expect(hog).toBeFocused();
});

test("the Town Directory lists every name and its lane in quest order, with the rule", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Directory Ranger");
  await page.getByRole("button", { name: /^Town Directory/ }).press("Enter");
  const card = page.getByRole("dialog", { name: "Town Directory" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("mod 9");
  const rows = card.getByRole("list", { name: "Names and their lanes, in quest order" }).getByRole("listitem");
  await expect(rows).toHaveCount(9);
  const lanes = [["Bramble", 2], ["Fizzwick", 6], ["Pennywhistle", 7], ["Quill", 8], ["Marta", 4], ["Sir Coo", 1], ["Chef Pepperpot", 3], ["Rosalind", 0], ["Ned", 5]];
  for (const [i, [name, lane]] of lanes.entries()) await expect(rows.nth(i)).toContainText(`${name} → Lane ${lane}`);
  await expect(card).toContainText("B = 2, 2 mod 9 = 2, so Lane 2.");
});

test("on a 390px phone the map and a Hashbury card fit without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Narrow Ranger");
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: /^Hashbury, Boss 1, Bramble's Ticket Booth/ }).press("Enter");
  const card = page.getByRole("dialog", { name: "The Forged Tickets" });
  await expect(card).toBeVisible();
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("the map with a Hashbury card open has no WCAG A/AA axe violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Axe Ranger");
  await page.getByRole("button", { name: /^Hashbury, Boss 5, The Hungry Hog/ }).press("Enter");
  await expect(page.getByTestId("hashbury-card")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Town Directory/ }).press("Enter");
  await expect(page.getByTestId("hashbury-card")).toBeVisible();
  const dir = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(dir.violations, JSON.stringify(dir.violations, null, 2)).toEqual([]);
});
