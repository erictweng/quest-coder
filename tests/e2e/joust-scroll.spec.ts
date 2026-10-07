import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

/** T3: the Royal Scroll in the combat log: a preview before the first Run, then the real replay, call by call. */
const joust = JSON.parse(readFileSync("content/server/tutorial-island-royal-joust.json", "utf8"));

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function closeIntro(page: Page) {
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
}

const earlier = readdirSync("content/server").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/server/${f}`, "utf8")))
  .filter((p) => p.island?.kind === "questline" && p.island.order < 4).sort((a, b) => a.island.order - b.island.order);

async function clearQuests(page: Page) {
  // Questline 4 opens after the island's earlier questlines.
  for (const pack of earlier) {
    for (const item of [...pack.quests, pack.boss]) {
      const response = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
      expect((await response.json()).passed, item.id).toBe(true);
    }
  }
  for (const item of joust.quests) {
    const response = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: joust.slug, challengeId: item.id, mode: "submit" } });
    expect((await response.json()).passed, item.id).toBe(true);
  }
}

test("the boss previews the example day, then replays the scroll call by call to the sunset total", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Scroll Watcher");
  await clearQuests(page);
  await page.goto(`/?quest=${joust.boss.id}`);
  await closeIntro(page);

  // Preview: the example day's 8 calls and a blank scroll, no answer given away.
  const preview = page.getByTestId("joust-scroll");
  await expect(preview).toHaveAttribute("data-kind", "preview");
  await expect(preview).toHaveAttribute("aria-label", /Example day: 8 calls.*blank/);
  await expect(preview).not.toContainText("27");

  await page.getByLabel("Python solution editor").fill(joust.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });

  const scene = page.getByTestId("joust-scroll");
  await expect(scene).toHaveAttribute("data-kind", "start");
  const step = page.getByRole("button", { name: "Step ▶" });
  const kinds: string[] = [];
  for (let i = 0; i < 9; i += 1) {
    await step.click();
    kinds.push((await scene.getAttribute("data-kind")) ?? "");
  }
  expect(kinds).toEqual(["write", "write", "write", "tear", "double", "write", "combo", "combo", "end"]);
  await expect(scene).toHaveAttribute("aria-label", /Royal Scroll, top line first: 14, 5, 9, -4, -2, 5/);
  await expect(scene).toContainText("= 27");
});

test("a wrong-order combo is drawn as the code wrote it, and the caption says so", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Muddled Herald");
  await clearQuests(page);
  await page.goto(`/?quest=${joust.boss.id}`);
  await closeIntro(page);
  await page.getByLabel("Python solution editor").fill(joust.boss.solution.code.replace("scroll[-1] + scroll[-2]", "scroll[0] + scroll[1]"));
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
  const scene = page.getByTestId("joust-scroll");
  const step = page.getByRole("button", { name: "Step ▶" });
  for (let i = 0; i < 7; i += 1) await step.click();
  await expect(scene).toHaveAttribute("data-kind", "combo");
  await expect(scene).toContainText("But your code wrote 3 on top");
});
