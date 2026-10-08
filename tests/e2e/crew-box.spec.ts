import AxeBuilder from "@axe-core/playwright";
import { expect, openCrew, openMap, test, type Browser, type BrowserContext, type Page } from "./fixtures";

/**
 * The crew box (components/frame/crew-box.tsx): the top bar's signed-in box holds your head, your party's heads
 * with a state dot each, and empty seats; one drop-down carries Profile · Settings · Log out, the player card and
 * the party list. The party compass (components/party/compass.tsx) is the READY / START button on the map.
 */

async function player(browser: Browser, name: string, phone = false): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {});
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  await expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
  return { page, context };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Promise<{ json(): Promise<unknown> }>): Promise<any> => (await r).json();
async function befriendAndInvite(a: Page, b: Page, bName: string) {
  const code = (await json(b.request.get("/api/friends"))).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await json(b.request.get("/api/friends"))).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
  const friends = (await json(a.request.get("/api/friends"))).friends.friends;
  await a.request.post("/api/party", { data: { action: "invite", friend: friends.find((f: { name: string }) => f.name === bName).id } });
  const invite = (await json(b.request.get("/api/party"))).party.incoming[0].id;
  await b.request.post("/api/party", { data: { action: "join", id: invite } });
}

test("solo: your head, two empty seats that invite, and the account menu; the bar keeps its height", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill("Crew Solo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
  const box = page.getByTestId("crew-box");
  await expect(box.getByRole("button", { name: "Your profile" })).toBeVisible();
  await expect(box.getByRole("button", { name: "Invite a friend to your party" })).toHaveCount(2);
  const barH = await page.getByTestId("top-bar").evaluate((el) => el.getBoundingClientRect().height);
  // Inviting opens the map with the friends book (Co-op).
  await box.getByRole("button", { name: "Invite a friend to your party" }).first().click();
  await expect(page.getByTestId("friends-book")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Campaigns" }).click();
  expect(await page.getByTestId("top-bar").evaluate((el) => el.getBoundingClientRect().height)).toBe(barH);
  await openCrew(page);
  await expect(page.getByTestId("crew-menu").getByTestId("party-head")).toHaveCount(0);
  const results = await new AxeBuilder({ page }).include('[data-testid="top-bar"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
});

test("party: heads with dots in the bar, the party list in the menu, the compass on the map; the menu drops over the map", async ({ browser }) => {
  const id = Date.now() % 100_000;
  const [ann, ben] = [`Ann${id}`, `Ben${id}`];
  const a = (await player(browser, ann)).page;
  const b = (await player(browser, ben)).page;
  await befriendAndInvite(a, b, ben);
  await a.reload(); await b.reload();
  await expect(a.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });

  // Heads: the leader's dot is gold; Ben's is grey until READY.
  const benSeat = a.locator(`[data-testid="crew-seat"][data-name="${ben}"]`);
  await expect(benSeat.getByRole("button", { name: `${ben}, not ready` })).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("crew-seats").getByRole("button", { name: "Invite a friend to your party" })).toHaveCount(1);
  await expect(a.locator(".mq-crew__dot.is-lead")).toHaveCount(1);

  // The party section is in the menu, and the menu sits over the map's layers (nothing covers it).
  await openMap(a);
  await openCrew(a);
  const menu = a.getByTestId("crew-menu");
  await expect(menu.getByTestId("party-head")).toContainText("You lead");
  await expect(menu.getByTestId("party-member").filter({ hasText: ben })).toContainText("Not ready");
  const covered = await menu.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 10);
    return !el.contains(hit);
  });
  expect(covered, "the menu is drawn over the map").toBe(false);
  await a.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // The map holds only the compass (plus controls); the old player card column is gone.
  await expect(a.getByTestId("party-compass")).toHaveAttribute("data-state", "idle");
  await expect(a.locator(".mq-hm-left")).toHaveCount(0);
  const compass = await a.getByTestId("party-compass").boundingBox();
  const map = await a.getByRole("region", { name: "World map" }).boundingBox();
  expect(compass!.x + compass!.width / 2).toBeGreaterThan(map!.x + map!.width / 2); // right side
  const zoom = await a.getByRole("button", { name: "Zoom in" }).boundingBox();
  expect(zoom!.x).toBeLessThan(map!.x + map!.width / 2); // buttons left

  // Ben presses the compass: READY ✓, needle north, his dot turns green on Ann's bar.
  await openMap(b);
  await b.getByRole("button", { name: "READY?" }).click();
  await expect(b.getByTestId("party-compass")).toHaveAttribute("data-state", "ready");
  await expect(benSeat.locator(".mq-crew__dot")).toHaveClass(/is-ready/, { timeout: 15_000 });

  // Leave from the menu; Ben leads alone and his seats empty out.
  await openCrew(a);
  await a.getByRole("button", { name: "Leave party" }).click();
  await expect(a.getByTestId("crew-seats").getByRole("button", { name: "Invite a friend to your party" })).toHaveCount(2);
  await expect(b.getByTestId("crew-seats").getByRole("button", { name: "Invite a friend to your party" })).toHaveCount(2, { timeout: 15_000 });
});

test("phone: heads fit in the bar, the menu opens full width, the compass sits above the tab bar", async ({ browser }) => {
  const id = Date.now() % 100_000;
  const [ann, ben] = [`Pann${id}`, `Pben${id}`];
  const a = (await player(browser, ann)).page;
  const b = (await player(browser, ben, true)).page;
  await befriendAndInvite(a, b, ben);
  await b.reload();
  await expect(b.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
  await expect(b.locator(`[data-testid="crew-seat"][data-name="${ann}"]`)).toBeVisible({ timeout: 15_000 });
  expect(await b.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await openCrew(b);
  const menu = await b.getByTestId("crew-menu").boundingBox();
  expect(menu!.width).toBeGreaterThan(300);
  await b.keyboard.press("Escape");
  await openMap(b);
  const compass = await b.getByTestId("party-compass").boundingBox();
  const tabs = await b.getByTestId("tab-bar").boundingBox();
  expect(compass!.y + compass!.height).toBeLessThan(tabs!.y);
});
