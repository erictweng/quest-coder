import { expect, test, type Page } from "@playwright/test";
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

test("with no island questline released, new players aren't asked and the island stays off the map and Campaigns", async ({ page }) => {
  test.skip(releasedIsland.length > 0, "an island questline is released");
  await signIn(page, "Fresh Recruit");
  await expect(page.getByRole("button", { name: /Tutorial Island/ })).toHaveCount(0);
  await expect(page.getByTestId("start-choice")).toHaveCount(0);
  await page.getByRole("button", { name: "Campaigns" }).first().click();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await expect(page.getByTestId("campaigns-island")).toHaveCount(0);
});
