import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

/**
 * Every screen has its own address. Refresh keeps the screen (and resumes a quest's attempt), Back/Forward step
 * between screens, a shared link opens fresh, and junk addresses fall back to Home.
 */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const q1 = forest.quests[0], q2 = forest.quests[1];
test.beforeEach(async ({ page }) => {
  await page.addInitScript(ids => ids.forEach(id => localStorage.setItem(`quest-coder:story-seen:${id}`, 'seen')), [q1.id, q2.id]);
});
const editor = (page: Page) => page.getByLabel("Python solution editor");
const path = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}
async function typeAndSave(page: Page, text: string) {
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/progress") && r.request().method() === "PUT" && (r.request().postData() ?? "").includes(text));
  await editor(page).fill(text);
  expect((await saved).ok()).toBeTruthy();
}
const nav = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first().click();

test("refresh keeps every screen, and a quest resumes the attempt in progress", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "Route Ranger");
  expect(path(page)).toBe("/");

  await nav(page, "Campaigns");
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await expect.poll(() => path(page)).toBe(`/campaigns/${forest.slug}`);
  await page.reload();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  expect(path(page)).toBe(`/campaigns/${forest.slug}`);

  await nav(page, "Quests");
  await page.getByRole("searchbox").fill("owl");
  await page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Not started" }).click();
  await expect.poll(() => path(page)).toBe("/quests?q=owl&status=notStarted");
  await page.reload();
  await expect(page.getByRole("heading", { name: "All quests" })).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveValue("owl");
  await expect(page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Not started" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Your profile" }).click();
  await expect(page.getByTestId("profile-settings")).toBeAttached();
  await expect.poll(() => path(page)).toBe("/profile");
  await page.reload();
  await expect(page.getByTestId("profile-settings")).toBeAttached();

  // A quest: refresh keeps the quest AND the code typed so far.
  await nav(page, "Quests");
  await page.getByRole("table").getByRole("button", { name: new RegExp(`: ${q1.title}$`) }).click();
  await expect(editor(page)).toHaveValue(q1.starterCode);
  await expect.poll(() => path(page)).toBe(`/quest/${q1.id}`);
  await typeAndSave(page, "# half-way through");
  await page.reload();
  await expect(page.getByRole("heading", { name: q1.title })).toBeVisible();
  await expect(editor(page)).toHaveValue("# half-way through");
  expect(path(page)).toBe(`/quest/${q1.id}`);
});

test("Back and Forward step through screens; the next quest is its own step", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "Back Ranger");
  await nav(page, "Campaigns");
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await page.getByTestId("campaign-detail").getByRole("button", { name: new RegExp(`: ${q1.title}$`) }).click();
  await expect(page.getByRole("heading", { name: q1.title })).toBeVisible();
  await typeAndSave(page, "# my attempt");
  await editor(page).fill(q1.solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  // The Forest Fibonacci replay can be long. Exercise its real Skip control rather than waiting for every call.
  await page.getByTestId("submit-moment").waitFor();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("button", { name: "Move to next quest" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: q2.title })).toBeVisible();
  expect(path(page)).toBe(`/quest/${q2.id}`);

  // Back/Forward never reload the page: this marker would vanish if they did.
  await page.evaluate(() => { (window as unknown as { __noReload: boolean }).__noReload = true; });
  await page.goBack();
  await expect(page.getByRole("heading", { name: q1.title })).toBeVisible();
  await expect(editor(page)).toHaveValue(q1.solution.code);
  expect(path(page)).toBe(`/quest/${q1.id}`);
  await page.goBack();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("region", { name: "Town hub" })).toBeVisible();
  expect(path(page)).toBe("/");
  await page.goForward();
  await expect(page.getByTestId("campaign-detail")).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: q1.title })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test("Google return target resumes the requested quest, not the saved last quest", async ({ page }) => {
  await signIn(page, "Return Ranger");
  await page.goto(`/quest/${q1.id}`);
  await typeAndSave(page, "# first draft");
  await page.goto(`/quest/${q2.id}`);
  await typeAndSave(page, "# second draft");
  await page.evaluate(id => sessionStorage.setItem("quest-coder:return-to", `/quest/${id}`), q1.id);
  // Exercise the callback landing, without contacting Google or pretending to perform OAuth.
  await page.goto("/?signed_in=1");
  await expect(editor(page)).toHaveValue("# first draft");
  await expect.poll(() => path(page)).toBe(`/quest/${q1.id}`);
  expect(await page.evaluate(() => sessionStorage.getItem("quest-coder:return-to"))).toBeNull();
  await page.waitForTimeout(1500);
  let saves = 0;
  page.on("request", request => { if (request.method() === "PUT" && request.url().includes("/api/progress")) saves++; });
  await page.waitForTimeout(5000);
  expect(saves).toBe(0);
});

test("links open fresh, old /?quest= links still work, and junk lands on Home", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Link Ranger");
  await page.goto(`/quest/${q1.id}`);
  await expect(page.getByRole("heading", { name: q1.title })).toBeVisible();
  await typeAndSave(page, "# from before");
  // Typing the address (a link) is a fresh attempt; only Refresh/Back/Continue resume.
  await page.goto(`/quest/${q1.id}`);
  await expect(editor(page)).toHaveValue(q1.starterCode);
  await page.goto(`/?quest=${q2.id}`);
  await expect(page.getByRole("heading", { name: q2.title })).toBeVisible();
  await expect.poll(() => path(page)).toBe(`/quest/${q2.id}`);
  for (const junk of ["/quest/no-such-quest", "/campaigns/no-such-region", "/nope-at-all"]) {
    const response = await page.goto(junk);
    if (junk === "/nope-at-all") { expect(response?.status()).toBe(404); continue; }
    await expect(page.getByText("Signed in as").first()).toBeVisible();
    await expect.poll(() => path(page)).toBe(junk.startsWith("/campaigns") ? `/campaigns/${forest.slug}` : "/");
  }
});
