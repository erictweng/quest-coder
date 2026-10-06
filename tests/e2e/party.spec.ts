import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

/** Parties (C2): invite from the friends book, the invite toast, party rows, READY, region, leave, remove. */
async function player(browser: Browser, name: string): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({ baseURL: use.baseURL, viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, isMobile: use.isMobile, hasTouch: use.hasTouch });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  return page;
}

/** Make two players friends through the API (the friends UI has its own spec). */
async function befriend(a: Page, b: Page) {
  const code = (await (await b.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await b.request.get("/api/friends")).json()).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
}

async function inviteFromBook(page: Page, friend: string) {
  await page.getByTestId("friends-toggle").click();
  const book = page.getByTestId("friends-book");
  await expect(book).toBeVisible();
  await book.getByRole("button", { name: `Invite ${friend} to your party` }).click();
  await expect(book.getByTestId("party-message")).toContainText("Invite sent");
  await page.keyboard.press("Escape");
}

test("party up: invite, join, ready, region, leader leaves, remove", async ({ browser }) => {
  test.setTimeout(120_000);
  const stamp = Date.now() % 100000;
  const [ada, bo, cy] = [`Ada${stamp}`, `Bo${stamp}`, `Cy${stamp}`];
  const a = await player(browser, ada);
  const b = await player(browser, bo);
  const c = await player(browser, cy);
  await befriend(a, b);
  await befriend(a, c);

  // Friends show online, and Ada invites Bo from the book.
  await a.reload();
  await a.getByTestId("friends-toggle").click();
  await expect(a.getByTestId("friend-row").filter({ hasText: bo })).toContainText("Online");
  await a.keyboard.press("Escape");
  await inviteFromBook(a, bo);
  await expect(a.getByTestId("party-invite")).toContainText(bo);
  await expect(a.getByTestId("party")).toContainText("Party leader");

  // Bo gets the invite toast (without Realtime: polled every 10 s, 3 s once in a party) and joins.
  const toast = b.getByTestId("party-invite-toast");
  await expect(toast).toContainText(`${ada} wants you in their party`, { timeout: 15_000 });
  await toast.getByRole("button", { name: "Join" }).click();
  await expect(toast).toHaveCount(0);
  await expect(b.getByTestId("party-member").filter({ hasText: ada })).toContainText("Leader");
  await expect(a.getByTestId("party-member").filter({ hasText: bo })).toContainText("Not ready", { timeout: 15_000 });

  // The leader waits; Bo presses READY on the map mark.
  await expect(a.getByTestId("party-mark")).toContainText(`Waiting for ${bo}`);
  await b.getByRole("button", { name: "READY?" }).click();
  await expect(b.getByRole("button", { name: "READY ✓" })).toHaveAttribute("aria-pressed", "true");
  await expect(a.getByTestId("party-mark")).toContainText("ALL READY", { timeout: 15_000 });

  // The leader picks a region from the map card: READY starts over.
  // Keyboard: the sign may sit under the top bar or the party list until the map is panned.
  await a.locator(".mq-hm-sign", { hasText: "Forest of Patience" }).press("Enter");
  await a.getByRole("button", { name: "♛ Make this the party's region" }).click();
  await expect(a.getByText("This is your party's region")).toBeVisible();
  await expect(b.getByTestId("party-mark")).toContainText("Party region: 1-DP: Forest of Patience Dojo", { timeout: 15_000 });
  await expect(b.getByRole("button", { name: "READY?" })).toBeVisible();

  const results = await new AxeBuilder({ page: a }).include('[data-testid="party"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Ada invites Cy, then leaves: Bo leads, and Cy can still join.
  await inviteFromBook(a, cy);
  await a.getByRole("button", { name: "Leave party" }).click();
  await expect(a.getByTestId("party")).toHaveCount(0);
  await expect(b.getByTestId("party")).toContainText("Party leader", { timeout: 15_000 });
  await expect(b.getByText(`${ada} left the party.`)).toBeVisible();
  const cToast = c.getByTestId("party-invite-toast");
  await expect(cToast).toBeVisible({ timeout: 15_000 });
  await cToast.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("party-member").filter({ hasText: cy })).toBeVisible({ timeout: 15_000 });

  // Bo removes Cy.
  await b.getByTestId("party-member").filter({ hasText: cy }).getByRole("button").first().click();
  await b.getByRole("button", { name: `Remove ${cy} from party` }).click();
  await expect(b.getByText(`${cy} was removed from the party.`)).toBeVisible();
  await expect(c.getByTestId("party")).toHaveCount(0, { timeout: 15_000 });
});

test("Not now declines; guests see no party; a stranger can't be invited", async ({ browser }) => {
  test.setTimeout(90_000);
  const stamp = Date.now() % 100000;
  const a = await player(browser, `Dee${stamp}`);
  const b = await player(browser, `Eli${stamp}`);
  await befriend(a, b);
  await inviteFromBook(a, `Eli${stamp}`);
  const toast = b.getByTestId("party-invite-toast");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await toast.getByRole("button", { name: "Not now" }).click();
  await expect(toast).toHaveCount(0);
  await expect(a.getByTestId("party-invite")).toHaveCount(0, { timeout: 15_000 });

  const stranger = await a.request.post("/api/party", { data: { action: "invite", friend: "999999" } });
  expect((await stranger.json()).result).toBe("not_friend");

  const guest = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  await guest.goto("/");
  expect((await guest.request.get("/api/party")).status()).toBe(401);
  await expect(guest.getByTestId("party")).toHaveCount(0);
});
