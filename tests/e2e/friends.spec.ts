import AxeBuilder from "@axe-core/playwright";
import { expect, openMap, test, type Browser, type BrowserContext, type Page } from "./fixtures";

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/** Friends (C1): codes, links, requests, accept/decline, remove, the F key, and the book's accessibility. */
async function player(browser: Browser, name: string, path = "/"): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({ baseURL: use.baseURL, viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, isMobile: use.isMobile, hasTouch: use.hasTouch });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(path);
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  return page;
}

async function openBook(page: Page, tab?: "Friends" | "Requests" | "Add friend") {
  if (!(await page.getByTestId("friends-book").isVisible().catch(() => false))) {
    // Home is bulletin-first: the Friends button sits on the map, so pull the map down first.
    if (await page.locator(".mq-home").count()) await openMap(page);
    await page.getByTestId("friends-toggle").click();
  }
  await expect(page.getByTestId("friends-book")).toBeVisible();
  if (tab) await page.getByTestId("friends-book").getByRole("tab", { name: tab }).click();
}

async function myCode(page: Page) {
  await openBook(page, "Add friend");
  const code = (await page.getByTestId("my-friend-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  return code;
}

test("two players become friends by code, then one removes the other", async ({ browser }) => {
  test.setTimeout(90_000);
  const ada = await player(browser, `Ada ${Date.now()}`);
  const bo = await player(browser, `Bo ${Date.now()}`);
  const adaCode = await myCode(ada);

  // Typed loosely: lowercase, no dash.
  await openBook(bo, "Add friend");
  await bo.getByLabel("Add a friend by code").fill(adaCode.toLowerCase().replace("-", ""));
  await bo.getByRole("button", { name: "Send request" }).click();
  await expect(bo.getByTestId("friend-request-status")).toContainText("Request sent");
  await bo.getByTestId("friends-book").getByRole("tab", { name: "Friends" }).click();
  await expect(bo.getByTestId("outgoing-row")).toHaveCount(1);

  // Ada sees the request on the button and in Requests.
  await ada.reload();
  await openMap(ada);
  await expect(ada.getByTestId("friends-toggle")).toHaveAccessibleName(/1 new request/);
  await openBook(ada, "Requests");
  await expect(ada.getByTestId("incoming-row")).toContainText("Bo");
  await ada.getByRole("button", { name: /^Accept Bo/ }).click();
  await expect(ada.getByTestId("incoming-row")).toHaveCount(0);
  await ada.getByTestId("friends-book").getByRole("tab", { name: "Friends" }).click();
  await expect(ada.getByTestId("friend-row")).toContainText("Lv 1");

  await bo.reload();
  await openBook(bo, "Friends");
  await expect(bo.getByTestId("friend-row")).toContainText("Ada");
  await expect(bo.getByTestId("outgoing-row")).toHaveCount(0);

  // Remove asks once more, then ends it for both.
  await bo.getByRole("button", { name: /^Remove Ada/ }).click();
  await bo.getByRole("button", { name: /^Remove Ada/ }).click();
  await expect(bo.getByTestId("friend-row")).toHaveCount(0);
  await ada.reload();
  await openBook(ada, "Friends");
  await expect(ada.getByTestId("friend-row")).toHaveCount(0);
});

test("an invite link fills the code; a new code retires the old one; declines stay quiet", async ({ browser }) => {
  test.setTimeout(90_000);
  const cy = await player(browser, `Cy ${Date.now()}`);
  const oldCode = await myCode(cy);

  // A guest opening the link signs in first; then the book opens with the code filled in.
  const dee = await player(browser, `Dee ${Date.now()}`, `/?friend=${oldCode}`);
  await expect(dee).toHaveURL(/\/$/);
  await expect(dee.getByTestId("friends-book")).toBeVisible();
  await expect(dee.getByLabel("Add a friend by code")).toHaveValue(oldCode);
  await dee.getByRole("button", { name: "Send request" }).click();
  await expect(dee.getByTestId("friend-request-status")).toContainText("Request sent");

  await cy.reload();
  await openBook(cy, "Requests");
  await cy.getByRole("button", { name: /^Decline Dee/ }).click();
  await expect(cy.getByTestId("incoming-row")).toHaveCount(0);
  await dee.reload();
  await openBook(dee, "Friends");
  await expect(dee.getByTestId("outgoing-row")).toHaveCount(1);

  await openBook(cy, "Add friend");
  await cy.getByRole("button", { name: "New code" }).click();
  await cy.getByRole("button", { name: "Yes, new code" }).click();
  await expect(cy.getByTestId("my-friend-code")).not.toHaveText(oldCode);

  const eve = await player(browser, `Eve ${Date.now()}`);
  await openBook(eve, "Add friend");
  await eve.getByLabel("Add a friend by code").fill(oldCode);
  await eve.getByRole("button", { name: "Send request" }).click();
  await expect(eve.getByTestId("friend-request-status")).toContainText("No player has that code");
  await eve.getByLabel("Add a friend by code").fill("NOPE");
  await eve.getByRole("button", { name: "Send request" }).click();
  await expect(eve.getByTestId("friend-request-status")).toContainText("Codes look like");
});

test("F opens the book on the map but not while typing; guests are asked to sign in; axe", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.locator("body").press("f");
  await expect(page.getByTestId("friends-book")).toBeVisible();
  await expect(page.getByTestId("friends-book")).toContainText("Sign in to add friends");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("friends-book")).toHaveCount(0);
  await expect(page.getByTestId("friends-toggle")).toBeFocused();

  await page.getByLabel("User name").fill("Fiona");
  await expect(page.getByTestId("friends-book")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText("Fiona");
  await openMap(page);
  await page.getByTestId("friends-toggle").click();
  await openBook(page, "Add friend");
  const results = await new AxeBuilder({ page }).include('[data-testid="friends-book"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
});
