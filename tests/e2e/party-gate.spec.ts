import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { type Browser, type BrowserContext, expect, type Page, postRun, test } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/** The boss ready room: once the party cleared the questline, everyone readies up and enters together. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));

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

/** Friends, party, forest questline: Ann clears Q1 + Q3, Ben clears Q2 (through the API). */
async function partyAtTheGate(a: Page, b: Page, bName: string, opts: { lastClearInUi?: boolean } = {}) {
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
  await a.request.post("/api/party", { data: { action: "pick", quest: forest.quests[0].id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: forest.quests[1].id } });
  const clears = [[a, forest.quests[0]], [b, forest.quests[1]], [a, forest.quests[2]]] as const;
  for (const [p, q] of opts.lastClearInUi ? clears.slice(0, 2) : clears) {
    await p.request.post("/api/party", { data: { action: "claim", quest: q.id } });
    const run = await (await postRun(p.request, { data: { source: q.solution.code, packSlug: forest.slug, challengeId: q.id, mode: "submit" } })).json();
    expect(run.passed).toBe(true);
  }
  // Let the "Quests assigned" deal finish so reloads land on the map.
  await expect.poll(async () => {
    const draft = (await (await a.request.get("/api/party")).json()).party.party.draft;
    return !draft || !draft.dealAt || Date.parse(draft.now) >= Date.parse(draft.dealAt) + 4_000;
  }, { timeout: 20_000, intervals: [500] }).toBe(true);
}

const gate = (p: Page) => p.getByTestId("boss-gate");
const stamp = (p: Page, name: string) => gate(p).locator(`[data-testid="gate-member"][data-name="${name}"]`);

test("everyone readies up: the card appears while solving, Not yet folds it, all Ready → 3-2-1 → both in the fight", async ({ browser }) => {
  test.setTimeout(150_000);
  const id = Date.now() % 100000;
  const [ann, ben] = [`Ari${id}`, `Bao${id}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await partyAtTheGate(a, b, ben, { lastClearInUi: true });

  // Ann is solving the last quest; Ben is on the map. The moment it's cleared, both get the card.
  const last = forest.quests[2];
  await a.request.post("/api/party", { data: { action: "claim", quest: last.id } });
  await a.goto(`/?quest=${last.id}`);
  await b.reload();
  await expect(gate(b)).toHaveCount(0);
  await a.getByLabel("Python solution editor").fill(last.solution.code);
  await a.getByTestId("submit-button").click();
  await expect(gate(a)).toBeVisible({ timeout: 20_000 });
  await expect(gate(a)).toContainText("All 3 quests cleared");
  await expect(gate(b)).toBeVisible({ timeout: 20_000 });
  await expect(gate(b)).toContainText("The boss gate is open");

  const results = await new AxeBuilder({ page: b }).include('[data-testid="boss-gate"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Ann is ready; Ben sees it.
  await gate(a).getByRole("button", { name: "⚔ Ready" }).click();
  await expect(stamp(b, ann)).toContainText("✓ Ready", { timeout: 15_000 });
  // Ben isn't yet: the card folds to a chip; the chip brings it back.
  await gate(b).getByRole("button", { name: "Not yet" }).click();
  await expect(gate(b)).toHaveCount(0);
  const chip = b.getByTestId("boss-gate-chip");
  await expect(chip).toContainText("1 of 2", { timeout: 15_000 });
  await chip.click();
  await gate(b).getByRole("button", { name: "⚔ Ready" }).click();

  // Everyone ready: both count down and land in the shared editor.
  for (const p of [a, b]) await expect(p.getByTestId("boss-countdown")).toContainText("Entering the boss room in", { timeout: 15_000 });
  for (const p of [a, b]) {
    await expect(p.getByTestId("boss-together")).toBeVisible({ timeout: 15_000 });
    await expect(p.getByTestId("submit-button")).toContainText("Submit Boss · 0 of 2", { timeout: 15_000 });
  }
  await expect(gate(a)).toHaveCount(0);
});

test("a teammate gone for 30 s doesn't block: the ready player goes in without them; they can join later", async ({ browser }) => {
  test.setTimeout(150_000);
  const id = Date.now() % 100000;
  const [ann, ben] = [`Avi${id}`, `Bly${id}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await partyAtTheGate(a, b, ben);
  await a.reload();
  await expect(gate(a)).toBeVisible({ timeout: 15_000 });
  await expect(gate(b)).toBeVisible({ timeout: 15_000 });
  await gate(a).getByRole("button", { name: "⚔ Ready" }).click();
  // Ben's tab goes away (his heartbeats stop).
  await b.goto("about:blank");
  await expect(stamp(a, ben)).toContainText("Offline", { timeout: 45_000 });
  await gate(a).getByRole("button", { name: `Go in without ${ben}` }).click();
  await expect(a.getByTestId("boss-together")).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("submit-button")).toContainText("Submit Boss · 0 of 1", { timeout: 15_000 });

  // Ben comes back: the fight is on without him; he joins from the toast.
  await b.goto("/");
  const toast = b.getByTestId("boss-toast");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await toast.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("boss-together")).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("submit-button")).toContainText("Submit Boss · 0 of 2", { timeout: 15_000 });
});
