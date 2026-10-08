import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, openCrew, openMap, test, type Browser, type BrowserContext, type Page } from "./fixtures";

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));

/** Parties (C2): invite from the friends book, the invite toast, party rows, READY, region, leave, remove. */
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

/** Make two players friends through the API (the friends UI has its own spec). */
async function befriend(a: Page, b: Page) {
  const code = (await (await b.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await b.request.get("/api/friends")).json()).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
}

async function inviteFromBook(page: Page, friend: string) {
  await openMap(page); // the Friends button sits on the map (Home is bulletin-first)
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
  await openMap(a);
  await a.getByTestId("friends-toggle").click();
  await expect(a.getByTestId("friend-row").filter({ hasText: bo })).toContainText("Online");
  await a.keyboard.press("Escape");
  await inviteFromBook(a, bo);
  await openCrew(a);
  await expect(a.getByTestId("party-invite")).toContainText(bo);
  await expect(a.getByTestId("party-head")).toContainText("You lead");

  // Bo gets the invite toast (without Realtime: polled every 10 s, 3 s once in a party) and joins.
  const toast = b.getByTestId("party-invite-toast");
  await expect(toast).toContainText(`${ada} wants you in their party`, { timeout: 15_000 });
  await toast.getByRole("button", { name: "Join" }).click();
  await expect(toast).toHaveCount(0);
  await openCrew(b);
  await expect(b.getByTestId("party-member").filter({ hasText: ada })).toContainText("Leader");
  await openCrew(a);
  await expect(a.getByTestId("party-member").filter({ hasText: bo })).toContainText("Not ready", { timeout: 15_000 });
  // The heads in the top bar carry a dot each: Ada leads, Bo isn't ready yet.
  await expect(a.locator('[data-testid="crew-seat"][data-name="' + bo + '"] .mq-crew__dot')).not.toHaveClass(/is-ready/);
  await a.keyboard.press("Escape");
  await b.keyboard.press("Escape");

  // The leader waits; Bo presses READY on the map mark.
  await expect(a.getByTestId("party-mark")).toContainText(`Waiting for ${bo}`);
  await b.getByRole("button", { name: "READY?" }).click();
  await expect(b.getByRole("button", { name: "READY ✓" })).toHaveAttribute("aria-pressed", "true");
  await expect(a.getByTestId("party-mark")).toContainText("Everyone's ready", { timeout: 15_000 });
  await expect(a.locator('[data-testid="crew-seat"][data-name="' + bo + '"] .mq-crew__dot')).toHaveClass(/is-ready/);
  await expect(a.getByTestId("party-compass")).toHaveAttribute("data-state", "idle");

  // The leader picks a region from the map card: READY stays (only START needs everyone READY).
  // Keyboard: the sign may sit under the top bar or the party list until the map is panned.
  await openMap(a);
  await a.locator(".mq-hm-sign", { hasText: "Forest of Patience" }).press("Enter");
  await a.getByRole("button", { name: "♛ Make this the party's region" }).click();
  await expect(a.getByText("This is your party's region")).toBeVisible();
  await expect(b.getByRole("button", { name: "READY ✓" })).toHaveAttribute("aria-pressed", "true");
  await expect(b.getByTestId("party-compass")).toHaveAttribute("data-state", "ready");
  await expect(a.getByRole("button", { name: "✕ START" })).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("party-compass")).toHaveAttribute("data-state", "start");
  await openCrew(b);
  await expect(b.getByTestId("party-head")).toContainText("1-DP: Forest of Patience Dojo", { timeout: 15_000 });
  await expect(b.getByTestId("party")).toContainText(`${ada} changed the party region.`);
  await b.keyboard.press("Escape");

  await openCrew(a);
  const results = await new AxeBuilder({ page: a }).include('[data-testid="crew-menu"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Ada invites Cy, then leaves: Bo leads, and Cy can still join.
  await inviteFromBook(a, cy);
  await openCrew(a);
  await a.getByRole("button", { name: "Leave party" }).click();
  await expect(a.getByTestId("party")).toHaveCount(0);
  await openCrew(b);
  await expect(b.getByTestId("party-head")).toContainText("You lead", { timeout: 15_000 });
  await expect(b.getByText(`${ada} left the party.`)).toBeVisible();
  const cToast = c.getByTestId("party-invite-toast");
  await expect(cToast).toBeVisible({ timeout: 15_000 });
  await cToast.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("party-member").filter({ hasText: cy })).toBeVisible({ timeout: 15_000 });

  // Bo removes Cy.
  await openCrew(b);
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
  contexts.push(guest.context());
  await guest.goto("/");
  expect((await guest.request.get("/api/party")).status()).toBe(401);
  await expect(guest.getByTestId("party")).toHaveCount(0);
});

/** The questline card folds on phones. */
async function unfold(card: ReturnType<Page["getByTestId"]>) {
  const toggle = card.getByRole("button", { name: /Party questline/ });
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
}

/** Party up through the API (the C2 test covers the UI): returns once b is in a's party with the region set and b READY. */
async function partyUp(a: Page, b: Page, bName: string) {
  await befriend(a, b);
  const friends = (await (await a.request.get("/api/friends")).json()).friends.friends as Array<{ id: string; name: string }>;
  await a.request.post("/api/party", { data: { action: "invite", friend: friends.find((f) => f.name === bName)!.id } });
  const invite = (await (await b.request.get("/api/party")).json()).party.incoming[0].id;
  await b.request.post("/api/party", { data: { action: "join", id: invite } });
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  await b.request.post("/api/party", { data: { action: "ready", ready: true } });
}

test("C3 questline: START, claim a locked quest, clear it in the leader's world, rewards once", async ({ browser }) => {
  test.setTimeout(120_000);
  const stamp = Date.now() % 100000;
  const [ada, bo] = [`Ann${stamp}`, `Ben${stamp}`];
  const a = await player(browser, ada);
  const b = await player(browser, bo);
  await partyUp(a, b, bo);
  const q2 = forest.quests[1];
  const q2Title = String(q2.title).replace(/^(Quest \d+|Boss):\s*/, "");

  // The leader STARTs (☝ Pick): 3 → 2 → 1, then everyone points at a quest.
  const q3 = forest.quests[2];
  // Ben left code in Q2 earlier; a party pick still opens it fresh.
  const oldDraft = "# Ben's old attempt";
  expect((await b.request.put("/api/progress", { data: { progress: { savedCode: { [q2.id]: oldDraft } } } })).ok()).toBeTruthy();
  await b.reload();
  await expect(b.getByText("Signed in as").first()).toBeVisible();
  await a.reload();
  await expect(a.getByRole("button", { name: "☝ Pick" })).toHaveAttribute("aria-pressed", "true");
  await a.getByRole("button", { name: "✕ START" }).click();
  await expect(b.getByTestId("party-draft")).toBeVisible({ timeout: 15_000 });
  for (const p of [a, b]) await expect(p.getByTestId("party-draft")).toHaveAttribute("data-phase", "pick", { timeout: 15_000 });
  // Ben points at Q2 (locked in his own campaign); Ann sees his hand. Then Ann takes Q3: everyone chose, so it closes.
  await b.locator(`[data-testid="draft-card"][data-quest="${q2.id}"]`).click();
  await expect(a.locator(`[data-testid="draft-card"][data-quest="${q2.id}"]`)).toHaveAttribute("aria-label", new RegExp(`Pointing: ${bo}`), { timeout: 15_000 });
  await a.locator(`[data-testid="draft-card"][data-quest="${q3.id}"]`).click();
  await expect(b.getByTestId("party-draft")).toHaveAttribute("data-phase", "deal", { timeout: 15_000 });
  await expect(b.getByTestId("party-draft")).toContainText("Open · first to finish takes it");
  // The deal ends and each quest opens by itself: Ben's is playable and marked as a party quest.
  await expect(b.getByTestId("party-quest-note")).toContainText(`${ada}'s world`, { timeout: 15_000 });
  await expect(b.getByText("This quest is locked.")).toHaveCount(0);
  await expect(b.getByLabel("Python solution editor")).toHaveValue(q2.starterCode);
  await expect(a.getByTestId("party-draft")).toHaveCount(0, { timeout: 15_000 });

  await a.goto("/");
  const card = a.getByTestId("party-questline");
  await expect(card).toContainText("0 of 3 cleared", { timeout: 15_000 });
  await unfold(card);
  await expect(card).toContainText("Counts in your world");
  await expect(card.getByTestId("party-boss")).toContainText("Clear all 3");
  await expect(a.getByTestId("party-quest").filter({ hasText: q2Title })).toContainText(`✎ ${bo}`);
  await openCrew(a);
  await expect(a.getByTestId("party-member").filter({ hasText: bo })).toContainText("Solving Q2");
  await a.keyboard.press("Escape");

  // Another quest someone claimed can't be taken.
  const taken = await a.request.post("/api/party", { data: { action: "claim", quest: q2.id } });
  expect((await taken.json()).result).toBe("taken");

  // Bo's Submit: Ann's campaign clears Q2 (no XP for Ann), Bo gets the rewards but his campaign doesn't move.
  const submit = () => b.request.post("/api/run", { data: { source: q2.solution.code, packSlug: forest.slug, challengeId: q2.id, mode: "submit" } });
  const first = await (await submit()).json();
  expect(first.passed).toBe(true);
  expect(first.party).toEqual({ cleared: true, leaderWorld: true });
  expect(first.reward.reason).toBe("party reward grant");
  expect(first.progress.cleared[q2.id]).toBeUndefined();
  const again = await (await submit()).json();
  expect(again.reward).toBeNull();
  const annProgress = (await (await a.request.get("/api/progress")).json()).progress;
  expect(annProgress.cleared[q2.id]).toBe(true);
  expect(annProgress.rewards.xp).toBe(0);

  await expect(card.getByTestId("party-quest").filter({ hasText: q2Title })).toContainText(`✓ ${bo}`, { timeout: 15_000 });

  // Party lock: mid-run Ben can't grade a quest he hasn't claimed, even one that's open in his own campaign...
  const q1 = forest.quests[0];
  const soloSubmit = () => b.request.post("/api/run", { data: { source: q1.solution.code, packSlug: forest.slug, challengeId: q1.id, mode: "submit" } });
  const refused = await soloSubmit();
  expect(refused.status()).toBe(409);
  expect((await refused.json()).code).toBe("party_locked");
  // ...once claimed it grades and pays (first clear ever); a replay pays nothing and still counts for the party.
  await b.request.post("/api/party", { data: { action: "claim", quest: q1.id } });
  const claimed = await (await soloSubmit()).json();
  expect(claimed.reward.xp).toBeGreaterThan(0);
  const replay = await (await soloSubmit()).json();
  expect(replay.party).toEqual({ cleared: true, leaderWorld: true });
  expect(replay.reward).toBeNull();
  // ...and after leaving, Q1 and Q2, already rewarded in the party, clear in his own campaign without paying again.
  await b.request.post("/api/party", { data: { action: "leave" } });
  const ownQ1 = await (await soloSubmit()).json();
  expect(ownQ1.progress.cleared[q1.id]).toBe(true);
  expect(ownQ1.reward).toBeNull();
  const own = await (await submit()).json();
  expect(own.progress.cleared[q2.id]).toBe(true);
  expect(own.reward).toBeNull();
  await expect(card).toContainText("2 of 3 cleared", { timeout: 15_000 });

  const results = await new AxeBuilder({ page: a }).include('[data-testid="party-questline"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // The leader ends the questline.
  await card.getByRole("button", { name: "End questline" }).click();
  await expect(card).toHaveCount(0);
});
