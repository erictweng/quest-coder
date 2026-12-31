import { readFileSync } from "node:fs";
import { type Browser, type BrowserContext, expect, type Page, postRun, test } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/**
 * Party lock (lib/party-lock.ts): once a party questline runs, members open only their own party quest, their run
 * clears (Replay), an Assist room they're in or the live boss. Everything else stays shut (map, Campaigns, Quests,
 * links, /api/run) until they leave the party or the leader ends the run. Solo players are untouched.
 */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));
const [Q1, Q2, Q3] = forest.quests as Array<{ id: string; title: string; solution: { code: string } }>;
const ELSEWHERE = vault.quests[0] as { id: string; title: string; solution: { code: string } };
const LOCKED_Q2 = "Party questline in progress: finish Q2, Assist a teammate or wait for the boss";
const LOCKED_FREE = "Party questline in progress: claim a quest, Assist a teammate or wait for the boss";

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

/** Ann leads, Ben joins; the forest questline starts with Ann on Q1 and Ben on Q2 (Q3 stays open). */
async function partyOfTwo(a: Page, b: Page) {
  const code = (await (await b.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await b.request.get("/api/friends")).json()).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
  const friend = (await (await a.request.get("/api/friends")).json()).friends.friends[0].id;
  await a.request.post("/api/party", { data: { action: "invite", friend } });
  await b.request.post("/api/party", { data: { action: "join", id: (await (await b.request.get("/api/party")).json()).party.incoming[0].id } });
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  await b.request.post("/api/party", { data: { action: "ready", ready: true } });
  expect((await (await a.request.post("/api/party", { data: { action: "start", mode: "pick" } })).json()).result).toBe("ok");
  await a.request.post("/api/party", { data: { action: "pick", quest: Q1.id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: Q2.id } });
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.run?.claims ?? []).length, { timeout: 20_000 }).toBe(2);
  // Let the "Quests assigned" deal finish (it covers the map and opens your quest), so reloads land on the map.
  await expect.poll(async () => {
    const draft = (await (await a.request.get("/api/party")).json()).party.party.draft;
    return !draft || !draft.dealAt || Date.parse(draft.now) >= Date.parse(draft.dealAt) + 4_000;
  }, { timeout: 20_000, intervals: [500] }).toBe(true);
}

const run = (p: Page, q: { id: string; solution: { code: string } }, packSlug: string) =>
  postRun(p.request, { data: { source: q.solution.code, packSlug, challengeId: q.id, mode: "submit" } });

/** The questline card folds itself on phones right after it mounts. */
async function questline(page: Page) {
  const card = page.getByTestId("party-questline");
  const toggle = card.getByRole("button", { name: /Party questline/ });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => { if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click(); return toggle.getAttribute("aria-expanded"); }).toBe("true");
  return card;
}
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const nav = (page: Page) => page.getByRole("navigation", { name: isPhone(page) ? "Main (phone)" : "Main", exact: true });
const editor = (page: Page) => page.getByLabel("Python solution editor");
const notice = (page: Page) => page.getByTestId("party-questline").getByTestId("party-run-notice");

test("party lock: a member stays on their party quest until they leave; the leader until end_run", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now() % 100000;
  const [ann, ben] = [`Ala${stamp}`, `Bex${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await partyOfTwo(a, b);

  // A link to a quest of another region: Ben lands on the map, the questline card says why. Nothing opens.
  await b.goto(`/?quest=${ELSEWHERE.id}`);
  await expect(notice(b)).toHaveText(LOCKED_Q2, { timeout: 15_000 });
  await expect(editor(b)).toHaveCount(0);
  await expect(b.getByTestId("solve-hud")).toHaveCount(0);
  expect(new URL(b.url()).searchParams.has("quest")).toBe(false);

  // Continue / Up next go to his own party quest, not the quest he was last on (set here to the vault quest).
  expect((await b.request.put("/api/progress", { data: { progress: { lastChallengeId: ELSEWHERE.id } } })).ok()).toBeTruthy();
  await b.reload();
  const upNext = b.getByRole("button", { name: /Up next/ });
  await expect(upNext).toContainText(Q2.title, { timeout: 15_000 });
  await b.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(editor(b)).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("solve-hud")).toContainText(Q2.title);
  await expect(b.getByText("This quest is locked.")).toHaveCount(0);

  // Campaigns and Quests rows for every other quest render the existing locked state with the party's reason.
  await b.getByRole("button", { name: "Home" }).click();
  await nav(b).getByRole("button", { name: "Campaigns" }).click();
  const trail = b.getByRole("list", { name: /Forest of Patience.*questline/ });
  await expect(trail.getByRole("listitem").nth(0)).toContainText(`Locked: ${LOCKED_Q2}`);
  await expect(trail.getByRole("listitem").nth(2)).toContainText(`Locked: ${LOCKED_Q2}`);
  await expect(trail.getByRole("listitem").nth(3)).toContainText(`Locked: ${LOCKED_Q2}`);
  await expect(trail.getByRole("listitem").nth(0).getByRole("button", { name: /Start|Replay|Resume/ })).toHaveCount(0);
  await nav(b).getByRole("button", { name: "Quests" }).click();
  const table = b.getByRole("table");
  const rowOf = (title: string) => table.locator("tbody tr").filter({ has: b.getByRole("rowheader", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }) });
  await expect(rowOf(Q1.title)).toHaveClass(/is-locked/);
  await expect(rowOf(Q1.title)).toContainText(LOCKED_Q2);
  await expect(rowOf(Q3.title)).toContainText(LOCKED_Q2);
  await expect(rowOf(Q1.title).getByRole("button")).toHaveCount(0);

  // The server refuses to grade a quest outside the party rule; his own claim grades.
  const refused = await run(b, ELSEWHERE, vault.slug);
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toEqual({ code: "party_locked", error: LOCKED_Q2 });
  const q3 = await run(b, Q3, forest.slug);
  expect(q3.status()).toBe(409);
  expect((await q3.json()).code).toBe("party_locked");
  const own = await (await run(b, Q2, forest.slug)).json();
  expect(own.passed).toBe(true);
  expect(own.party).toEqual({ cleared: true, leaderWorld: true });

  // Cleared in this run: Replay opens it; Assist on Ann's quest opens her editor; the lock reason now says "claim".
  await b.goto("/");
  const card = await questline(b);
  await expect(card.getByRole("button", { name: "Replay Q2" })).toBeVisible({ timeout: 15_000 });
  await card.getByRole("button", { name: "Replay Q2" }).click();
  await expect(editor(b)).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("party-moves-solve")).toContainText("Replaying Q2");
  await b.goto(`/?quest=${ELSEWHERE.id}`);
  await expect(notice(b)).toHaveText(LOCKED_FREE, { timeout: 15_000 });
  await questline(b);
  await card.getByRole("button", { name: `Assist ${ann}` }).click();
  await expect(b.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("assist-banner")).toContainText(`Assisting ${ann}`);
  // Back on the map and in again through a link: the room he's in opens by the rule.
  await b.goto(`/?quest=${Q1.id}`);
  await expect(b.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });

  // Ann (leader) is locked the same way until she ends the run.
  await a.goto(`/?quest=${ELSEWHERE.id}`);
  await expect(notice(a)).toHaveText("Party questline in progress: finish Q1, Assist a teammate or wait for the boss", { timeout: 15_000 });
  await expect(editor(a)).toHaveCount(0);
  expect((await run(a, ELSEWHERE, vault.slug)).status()).toBe(409);

  // Ben leaves the party: the lock is gone for him (the link opens, the server grades).
  await b.request.post("/api/party", { data: { action: "leave" } });
  await b.goto(`/?quest=${ELSEWHERE.id}`);
  await expect(editor(b)).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("solve-hud")).toContainText(ELSEWHERE.title);
  // (The vault quest may still be shut by his own campaign's prerequisites; the party no longer has a say.)
  expect((await (await run(b, ELSEWHERE, vault.slug)).json()).code).not.toBe("party_locked");

  // The leader ends the run: she roams again too.
  await a.goto("/");
  await (await questline(a)).getByRole("button", { name: "End questline" }).click();
  await expect(a.getByTestId("party-questline")).toHaveCount(0, { timeout: 15_000 });
  await a.goto(`/?quest=${ELSEWHERE.id}`);
  await expect(editor(a)).toBeVisible({ timeout: 15_000 });
  expect((await (await run(a, ELSEWHERE, vault.slug)).json()).code).not.toBe("party_locked");
});
