import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, openCrew, test, type Browser, type BrowserContext, type Page } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/** Assist chips: once your quest is done, a ✚ chip per teammate still solving (solve top bar + map card) → Hop in. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const [Q1, Q2] = forest.quests as Array<{ id: string; solution: { code: string } }>;

async function player(browser: Browser, name: string): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({ baseURL: use.baseURL, viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, isMobile: use.isMobile, hasTouch: use.hasTouch });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  return page;
}

/** Ann leads and picks Q1, Ben picks Q2 (forest questline, via the API). */
async function party(a: Page, b: Page, bName: string) {
  const code = (await (await b.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await b.request.get("/api/friends")).json()).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
  const friends = (await (await a.request.get("/api/friends")).json()).friends.friends as Array<{ id: string; name: string }>;
  await a.request.post("/api/party", { data: { action: "invite", friend: friends.find((f) => f.name === bName)!.id } });
  const invite = (await (await b.request.get("/api/party")).json()).party.incoming[0].id;
  await b.request.post("/api/party", { data: { action: "join", id: invite } });
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  await b.request.post("/api/party", { data: { action: "ready", ready: true } });
  await a.request.post("/api/party", { data: { action: "start", mode: "pick" } });
  await a.request.post("/api/party", { data: { action: "pick", quest: Q1.id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: Q2.id } });
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.run?.claims ?? []).length, { timeout: 20_000 }).toBe(2);
  await expect.poll(async () => {
    const draft = (await (await a.request.get("/api/party")).json()).party.party.draft;
    return !draft || !draft.dealAt || Date.parse(draft.now) >= Date.parse(draft.dealAt) + 4_000;
  }, { timeout: 20_000, intervals: [500] }).toBe(true);
}

test("finish your quest → a ✚ chip for the teammate still solving → Hop in joins their editor", async ({ browser }) => {
  test.setTimeout(150_000);
  const id = Date.now() % 100000;
  const [ann, ben] = [`Aja${id}`, `Bru${id}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await party(a, b, ben);

  // Ann is solving Q1: no chips yet.
  await a.goto(`/?quest=${Q1.id}`);
  await expect(a.getByLabel("Python solution editor")).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("assist-tray")).toHaveCount(0);
  await a.getByLabel("Python solution editor").fill(Q1.solution.code);
  await a.getByTestId("submit-button").click();

  // Cleared: Ben's chip shows in the solve top bar (and stays after the "What next?" card closes).
  const chip = a.getByTestId("assist-tray").getByTestId("assist-chip");
  await expect(chip).toHaveAttribute("data-name", ben, { timeout: 20_000 });
  await expect(a.getByTestId("solve-hud").getByTestId("assist-chip")).toBeVisible();
  // Ben is still solving: no chips for him.
  await b.goto(`/?quest=${Q2.id}`);
  await expect(b.getByLabel("Python solution editor")).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("assist-tray")).toHaveCount(0);

  // A click opens the card; nothing is joined until Hop in. Not now closes it.
  await chip.click();
  const pop = a.getByTestId("assist-pop");
  await expect(pop).toContainText(`${ben} keeps Submit and the rewards`);
  const results = await new AxeBuilder({ page: a }).include('[data-testid="assist-tray"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  await pop.getByRole("button", { name: "Not now" }).click();
  await expect(pop).toHaveCount(0);
  await expect(a.getByTestId("shared-editor")).toHaveCount(0);

  // The crew menu's row has the same chip.
  await a.goto("/");
  await openCrew(a);
  const row = a.locator(`[data-testid="party-member"][data-name="${ben}"]`);
  await expect(row.getByTestId("assist-chip")).toBeVisible({ timeout: 15_000 });

  // Hop in from the map: Ann lands in Ben's shared editor as a helper; Ben sees her.
  await row.getByTestId("assist-chip").click();
  await a.getByTestId("assist-pop").getByRole("button", { name: "Hop in" }).click();
  await expect(a.getByTestId("shared-editor")).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("assist-note-solve")).toContainText(`Assisting ${ben}`, { timeout: 15_000 });
  await expect(b.getByTestId("assist-owner-note")).toContainText(ann, { timeout: 15_000 });
  // While helping, the chip says "Back to editor".
  await a.getByTestId("assist-tray").getByTestId("assist-chip").click();
  await expect(a.getByTestId("assist-pop")).toContainText(`Helping ${ben}`);
});
