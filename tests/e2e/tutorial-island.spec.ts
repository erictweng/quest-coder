import { expect, test, type Page } from "@playwright/test";
import { openMap } from "./fixtures";
import { readdirSync, readFileSync } from "node:fs";

/**
 * Tutorial Island (T1 plumbing): its own map category apart from the region chain, a first-login choice for new
 * players, and nothing visible while no island questline is released.
 */
const packs = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")));
const releasedIsland = packs.filter((p) => p.island && p.status !== "preview");

async function signIn(page: Page, name: string, path = "/") {
  await page.goto(path);
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

test("the first-login choice is stored once on the account (server-owned, a second answer is ignored)", async ({ page }) => {
  await signIn(page, "Choice Keeper");
  const bad = await page.request.post("/api/progress", { data: { action: "choose_start", choice: "volcano" } });
  expect(bad.status()).toBe(400);
  const first = await (await page.request.post("/api/progress", { data: { action: "choose_start", choice: "forest" } })).json();
  expect(first.progress.startChoice).toBe("forest");
  const second = await (await page.request.post("/api/progress", { data: { action: "choose_start", choice: "island" } })).json();
  expect(second.progress.startChoice).toBe("forest");
  // A client save can't change it.
  await page.request.put("/api/progress", { data: { progress: { startChoice: "island" } } });
  expect((await (await page.request.get("/api/progress")).json()).progress.startChoice).toBe("forest");
});

test("released: without preview mode, new players are asked once and the island shows on the map, Campaigns and Quests", async ({ page }) => {
  test.skip(releasedIsland.length === 0, "no island questline is released");
  await signIn(page, "Island Arrival");
  const choice = page.getByTestId("start-choice");
  await expect(choice).toBeVisible();
  await choice.getByRole("button", { name: /Tutorial Island/ }).click();
  await expect(choice).toHaveCount(0);
  const island = page.getByTestId("campaigns-island");
  for (const pack of releasedIsland) await expect(island.getByRole("button", { name: new RegExp(pack.title) })).toBeVisible();
  await expect(page.getByTestId("campaign-detail")).toContainText("Questline 1");
  await page.getByRole("button", { name: "Quest Coder home" }).first().click();
  await openMap(page);
  await expect(page.getByRole("button", { name: /Tutorial Island\s*Recommended for beginners/ })).toBeAttached();
  await expect(page.getByTestId("island-stop")).toHaveCount(releasedIsland.length);
  await page.getByRole("button", { name: "Quests", exact: true }).filter({ visible: true }).first().click();
  const dragon = releasedIsland.find((p) => p.island.kind === "questline" && p.island.order === 1);
  await expect(page.getByRole("table").getByText(dragon.quests[0].title, { exact: true })).toBeVisible();
  // The Region filter lists the long island names; it must not widen the page (phones scrolled sideways).
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.reload();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  await expect(page.getByTestId("start-choice")).toHaveCount(0);
});

test("with no island questline released, new players aren't asked and the island stays off the map and Campaigns", async ({ page }) => {
  test.skip(releasedIsland.length > 0, "an island questline is released");
  await signIn(page, "Fresh Recruit");
  await expect(page.getByRole("button", { name: /Tutorial Island/ })).toHaveCount(0);
  await expect(page.getByTestId("start-choice")).toHaveCount(0);
  await page.getByRole("button", { name: "Campaigns" }).first().click();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await expect(page.getByTestId("campaigns-island")).toHaveCount(0);
});
