import { expect, test, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

const BASE_URL = "http://localhost:3170";
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const firstQuest = pack.quests[0];

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("header").getByText("Signed in as").first()).toContainText(name);
}

async function expectNoViewportOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }))).toEqual(
    expect.objectContaining({ viewport: expect.any(Number), document: expect.any(Number) })
  );
  const widths = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  expect(widths.document, `document width ${widths.document} exceeded viewport ${widths.viewport}`).toBeLessThanOrEqual(widths.viewport);
}

test("focused signed-in solve flow works without viewport overflow", async ({ page, browser }, testInfo) => {
  const marker = `# personal draft ${testInfo.project.name}`;
  await signIn(page, `Smoke ${testInfo.project.name}`);
  await expectNoViewportOverflow(page);

  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const editor = page.getByLabel("Python solution editor");
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/progress") && response.request().method() === "PUT" && (response.request().postData() ?? "").includes(marker));
  await editor.fill(marker);
  const saveResponse = await saved;
  expect(saveResponse.status(), await saveResponse.text()).toBe(200);

  // A reload stays on the quest with the draft; so does going home and pressing Continue.
  await page.reload();
  await expect(editor).toHaveValue(marker);
  await expect(page.getByTestId("solve-hud")).toContainText(`Smoke ${testInfo.project.name}`);
  await page.getByRole("button", { name: "Quest Coder home" }).first().click();
  await expect(page.locator("header").getByText("Signed in as").first()).toContainText(`Smoke ${testInfo.project.name}`);
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(editor).toHaveValue(marker);

  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const notebook = page.getByRole("dialog", { name: firstQuest.title });
  await expect(notebook).toBeVisible();
  const questionTab = page.getByRole("tab", { name: "Question" });
  await expect(questionTab).toBeFocused();
  await questionTab.press("Escape");
  await expect(notebook).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open quest notebook" })).toBeFocused();

  await editor.fill(firstQuest.solution.code);
  // Run basic runs in this browser (Python in a Web Worker), with no call to the server.
  let serverRuns = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/run")) serverRuns += 1; });
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 60_000 });
  expect(serverRuns).toBe(0);
  await expectNoViewportOverflow(page);

  const isolated = await browser.newContext({ baseURL: BASE_URL });
  const isolatedPage = await isolated.newPage();
  await isolatedPage.goto("/");
  await expect(isolatedPage.getByTestId("session-loading")).toHaveCount(0);
  await isolatedPage.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(isolatedPage.getByLabel("Python solution editor")).not.toHaveValue(marker);
  expect((await isolatedPage.request.get("/api/progress")).status()).toBe(401);
  await isolated.close();
});

test("numbers use the plain digit font in every browser, and quest titles aren't doubled", async ({ page }, testInfo) => {
  await signIn(page, `Digits ${testInfo.project.name}`);
  // The digits-only face (unicode-range 0-9) loads and is first in the UI font stack.
  await expect.poll(() => page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((face) => /U\+3[0-9]-39|U\+30-39/i.test(face.unicodeRange) && face.status === "loaded");
  })).toBe(true);
  const stack = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(stack.split(",")[0]).toMatch(/digits/i);

  await page.getByRole("button", { name: "Quests", exact: true }).first().click();
  await expect(page.getByText(`${firstQuest.title}`, { exact: true })).toBeVisible();
  await expect(page.getByText(/Quest 1: Quest 1|Boss: Boss/)).toHaveCount(0);
});
