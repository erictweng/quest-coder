import { expect, test, type Page } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/** Error marks: after Run / Submit the first error gets a red bar on its line and a squiggle under the exact spot. */

async function openFirstQuest(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
}

const editor = (page: Page) => page.getByLabel("Python solution editor");
const bar = (page: Page) => page.getByTestId("editor-error-line");
const squiggle = (page: Page) => page.getByTestId("editor-error-squiggle");

/** Put the caret at the end of a 1-based line and type there (like a player would). */
async function typeAtEndOfLine(page: Page, line: number, text: string) {
  await editor(page).evaluate((el, line) => {
    const area = el as HTMLTextAreaElement;
    const lines = area.value.split("\n");
    const at = lines.slice(0, line).join("\n").length;
    area.focus();
    area.setSelectionRange(at, at);
  }, line);
  await page.keyboard.type(text);
}

/** The characters the squiggle sits under. */
const underlined = (page: Page) => squiggle(page).evaluate((el) => {
  const start = Number(el.getAttribute("data-start"));
  const end = Number(el.getAttribute("data-end"));
  const line = Number(document.querySelector("[data-testid='editor-error-line']")!.getAttribute("data-line"));
  return (document.querySelector("textarea") as HTMLTextAreaElement).value.split("\n")[line - 1].slice(start, end);
});

const RUNTIME = "class Solution:\n    def fib(self, n):\n        ways = [1, 1]\n        total = 0\n        total = (n + 1) // (total * 0)\n        return total\n";

test("a runtime error on Run marks its line and the exact expression; typing on that line clears it", async ({ page }) => {
  test.setTimeout(120_000);
  await openFirstQuest(page, "Squiggle Scout");
  await editor(page).fill(RUNTIME);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(bar(page)).toHaveAttribute("data-line", "5", { timeout: 60_000 });
  // The browser's Python knows the columns: the squiggle sits under the failing expression only.
  expect(await underlined(page)).toBe("(n + 1) // (total * 0)");
  await expect(page.locator(".mq-gutter-error")).toHaveText("5");
  // The bar and squiggle are drawn on the error line.
  const geo = await page.evaluate(() => {
    const area = document.querySelector("textarea")!.getBoundingClientRect();
    return { area: area.top, bar: document.querySelector("[data-testid='editor-error-line']")!.getBoundingClientRect().top, ink: document.querySelector("[data-testid='editor-error-squiggle']")!.getBoundingClientRect().top };
  });
  expect(Math.round(geo.bar - geo.area)).toBeGreaterThanOrEqual(4 * 24);
  expect(Math.round(geo.bar - geo.area)).toBeLessThanOrEqual(4 * 24 + 4);
  expect(Math.abs(geo.ink - geo.bar)).toBeLessThanOrEqual(1);
  // The message stays in the combat log.
  await expect(page.getByTestId("cases-panel")).toContainText("line 5");

  // An edit above moves the mark with its line.
  await typeAtEndOfLine(page, 1, "\n# count the nests");
  await expect(bar(page)).toHaveAttribute("data-line", "6");
  expect(await underlined(page)).toBe("(n + 1) // (total * 0)");
  // Typing on the error line clears the mark.
  await typeAtEndOfLine(page, 6, " ");
  await expect(bar(page)).toHaveCount(0);
  await expect(squiggle(page)).toHaveCount(0);
  await expect(page.locator(".mq-gutter-error")).toHaveCount(0);
});

test("a syntax error is marked the same way, a clean run clears it, and Submit marks errors too", async ({ page }) => {
  test.setTimeout(120_000);
  await openFirstQuest(page, "Colon Hunter");
  await editor(page).fill("class Solution:\n    def fib(self, n):\n        total = 0\n        for i in range(n)\n            total += i\n        return total\n");
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(bar(page)).toHaveAttribute("data-line", "4", { timeout: 60_000 });
  // A missing ':' points just past the end of the line: the squiggle is still two characters wide.
  const span = await squiggle(page).evaluate((el) => Number(el.getAttribute("data-end")) - Number(el.getAttribute("data-start")));
  expect(span).toBeGreaterThanOrEqual(2);
  // A run with no error removes the marks.
  await editor(page).fill("class Solution:\n    def fib(self, n):\n        return 0\n");
  await expect(bar(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("case-row").first()).toBeVisible({ timeout: 60_000 });
  await expect(bar(page)).toHaveCount(0);

  // Submit (graded on the runner) marks its first error as well.
  await editor(page).fill("class Solution:\n    def fib(self, n):\n        return (\n");
  await page.getByRole("button", { name: /Submit/ }).click();
  await expect(bar(page)).toBeVisible({ timeout: 60_000 });
  await expect(squiggle(page)).toBeVisible();
});
