import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/**
 * Every open of a quest is a fresh attempt (starter code): map, Campaigns, Quests, Replay. Continue picks the last
 * attempt back up, and so does a reload of the quest's page (/quest/<id>). Past attempts stay in the Log.
 */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const q1 = forest.quests[0];

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function typeAndSave(page: Page, text: string) {
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/progress") && r.request().method() === "PUT" && (r.request().postData() ?? "").includes(text));
  await page.getByLabel("Python solution editor").fill(text);
  expect((await saved).ok()).toBeTruthy();
}

async function home(page: Page) {
  await page.getByRole("button", { name: "Quest Coder home" }).first().click();
  await expect(page.getByRole("region", { name: "Town hub" })).toBeVisible();
}

async function openFromQuests(page: Page, title: string) {
  await page.getByRole("button", { name: "Quests", exact: true }).filter({ visible: true }).first().click();
  await page.getByRole("table").getByRole("button", { name: new RegExp(`: ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).click();
}

test("opening a quest starts fresh; Continue picks the last attempt back up, even after a reload", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Fresh Start");
  const editor = page.getByLabel("Python solution editor");

  await openFromQuests(page, q1.title);
  await expect(editor).toHaveValue(q1.starterCode);
  await typeAndSave(page, "# attempt one");

  // Continue: the same attempt.
  await home(page);
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(editor).toHaveValue("# attempt one");

  // Opening it again from the Quests table: a new attempt.
  await home(page);
  await openFromQuests(page, q1.title);
  await expect(editor).toHaveValue(q1.starterCode);

  // ...and from Campaigns.
  await typeAndSave(page, "# attempt two");
  await home(page);
  await page.getByRole("button", { name: "Campaigns", exact: true }).filter({ visible: true }).first().click();
  await page.getByTestId("campaign-detail").getByRole("button", { name: new RegExp(`: ${q1.title}$`) }).click();
  await expect(editor).toHaveValue(q1.starterCode);

  // A reload mid-attempt stays on the quest and keeps the attempt; so does Continue from Home.
  await typeAndSave(page, "# attempt three");
  await page.reload();
  await expect(editor).toHaveValue("# attempt three");
  await home(page);
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(editor).toHaveValue("# attempt three");
});

test("Replay on a cleared quest opens a fresh editor, and the earlier Submit is still in the Log", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Fresh Replay");
  const editor = page.getByLabel("Python solution editor");
  await openFromQuests(page, q1.title);
  await editor.fill(q1.solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.cleared[q1.id], { timeout: 30_000 }).toBe(true);
  await page.goto("/");
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  await openFromQuests(page, q1.title);
  await expect(editor).toHaveValue(q1.starterCode);
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  await page.getByRole("tab", { name: "Log" }).click();
  await expect(page.getByTestId("attempt-row").first()).toBeVisible();
});
