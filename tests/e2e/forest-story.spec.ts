import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./fixtures";
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
async function open(page: Page, index: number) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Forest${index}${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  for (const q of pack.quests.slice(0, index)) {
    const response = await page.request.post("/api/run", { data: { source: q.solution.code, packSlug: pack.slug, challengeId: q.id, mode: "submit" } });
    expect((await response.json()).passed).toBe(true);
  }
  await page.goto(`/?quest=${pack.quests[index].id}`);
  await expect(page.getByTestId("story-strip")).toBeVisible();
}
for (const [index, actor] of ["pip", "ulla", "mallow"].entries()) {
  test(`${actor}: animated encounter, Pause, Skip, seen, Story replay and generic code replay`, async ({ page }, testInfo) => {
    const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await open(page, index);
    const strip = page.getByTestId("story-strip"), scene = strip.getByTestId("forest-story-scene");
    await expect(scene).toHaveAttribute("data-actor", actor);
    await expect(strip).toHaveAttribute("data-placement", (page.viewportSize()?.width ?? 1280) < 640 ? "overlay" : "log");
    const before = await scene.innerHTML();
    await expect.poll(() => scene.innerHTML()).not.toBe(before);
    await strip.getByRole("button", { name: "⏸ Pause" }).click();
    await page.waitForTimeout(100);
    const paused = await scene.innerHTML();
    await page.waitForTimeout(300);
    expect(await scene.innerHTML()).toBe(paused);
    await page.screenshot({ path: process.env.FOREST_SHOTS ? `${process.env.FOREST_SHOTS}/${actor}-${page.viewportSize()!.width}.png` : testInfo.outputPath(`${actor}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const box = await strip.boundingBox(); expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);
    await strip.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByTestId("illustrated-statement")).toBeVisible();
    await expect(page.getByTestId("story-panel")).toHaveCount(4);
    await expect(page.getByTestId("story-example")).toContainText(pack.quests[index].story.example[0].result);
    await page.goto(`/?quest=${pack.quests[index].id}`);
    await expect(page.getByTestId("illustrated-statement")).toBeVisible();
    await expect(strip).toHaveCount(0);
    await page.getByRole("button", { name: "▶ Story" }).click();
    await expect(strip).toHaveAttribute("data-beat", "0");
    await strip.getByRole("button", { name: "Skip" }).click();
    await page.getByLabel("Python solution editor").fill(pack.quests[index].solution.code);
    await page.getByRole("button", { name: "Run basic" }).click();
    await expect(page.getByTestId("cases-panel")).toBeVisible({ timeout: 60000 });
    await page.getByRole("button", { name: "View Animation" }).click();
    await expect(page.getByTestId("replay-view")).toBeVisible();
    await expect(page.getByTestId("stairs-scene")).toHaveCount(0);
    await expect(page.getByTestId("forest-story-scene")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test(`${actor}: reduced-motion stills expose every hook and rule without autoplay`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, index);
    const strip = page.getByTestId("story-strip");
    const still = await strip.locator("svg").innerHTML();
    await page.waitForTimeout(300);
    expect(await strip.locator("svg").innerHTML()).toBe(still);
    for (const [i, beat] of pack.quests[index].story.intro.beats.entries()) {
      await expect(strip).toHaveAttribute("data-beat", String(i));
      await expect(page.getByTestId("story-caption")).toHaveText(beat.caption);
      await expect(strip.getByTestId("forest-story-scene")).toHaveAttribute("data-action", beat.picture.split("/")[1]);
      const bounds = await strip.evaluate(el => { const r=el.getBoundingClientRect(); return {top:r.top,bottom:r.bottom}; });
      if (page.viewportSize()!.width < 640) { expect(bounds.top).toBeGreaterThanOrEqual(0); expect(bounds.bottom).toBeLessThanOrEqual(page.viewportSize()!.height); }
      await strip.getByRole("button", { name: "Next ▶" }).click();
    }
    await expect(strip).toHaveCount(0);
    await expect(page.getByTestId("illustrated-statement")).toBeVisible();
  });
}

test("Ulla explains a fixed cave and the two journeys; notebook keeps the approved story readable", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, 1);
  const strip = page.getByTestId("story-strip");
  const next = strip.getByRole("button", { name: "Next ▶" });
  for (let i = 0; i < 6; i++) await next.click();
  const map = strip.getByTestId("ulla-path-map");
  await expect(map).toHaveAttribute("data-route", "LR");
  await expect(map).toHaveAttribute("data-rows", "2");
  await expect(map).toHaveAttribute("data-position", "1");
  await next.click();
  await expect(map).toHaveAttribute("data-route", "RL");
  await expect(map).toHaveAttribute("data-count", "2");
  await expect(strip).toContainText("1 + 1 = 2");
  await next.click();
  await expect(map).toHaveAttribute("data-rows", "6");
  await expect(map).toHaveAttribute("data-position", "3");
  await expect(map).toHaveAttribute("data-count", "20");
  await page.screenshot({ path: process.env.ULLA_SHOTS ? `${process.env.ULLA_SHOTS}/cave-six-${page.viewportSize()!.width}.png` : testInfo.outputPath("cave-six.png") });
  await next.click();
  await expect(strip).toContainText("No recount!");
  await next.click();
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const statement = page.getByTestId("problem-statement"), story = page.getByTestId("problem-story");
  await expect(statement).toContainText("Return a number, not directions");
  await expect(statement).toContainText("Once you reach the cave’s row, the journey ends");
  await expect(story).toContainText("straightens her spectacles with great dignity");
  await expect(story).toContainText("Exactly what I remembered");
  expect(await story.evaluate(el => getComputedStyle(el).whiteSpace)).toBe("pre-line");
  await page.screenshot({ path: process.env.ULLA_SHOTS ? `${process.env.ULLA_SHOTS}/notebook-${page.viewportSize()!.width}.png` : testInfo.outputPath("notebook.png") });
});
