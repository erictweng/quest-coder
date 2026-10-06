import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/** C4: the party boss fight together: Fight together, join from the toast, shared live editing, cursors, pings. */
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

/** Friends, party, forest questline started, every quest cleared by the party (through the API). */
export async function partyAtTheGate(a: Page, b: Page, bName: string) {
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
  // Both choose at once (picks are accepted during the countdown), so the questline starts right away.
  await a.request.post("/api/party", { data: { action: "pick", quest: forest.quests[0].id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: forest.quests[1].id } });
  for (const [p, q] of [[a, forest.quests[0]], [b, forest.quests[1]], [a, forest.quests[2]]] as const) {
    await p.request.post("/api/party", { data: { action: "claim", quest: q.id } });
    const run = await (await p.request.post("/api/run", { data: { source: q.solution.code, packSlug: forest.slug, challengeId: q.id, mode: "submit" } })).json();
    expect(run.passed).toBe(true);
  }
}

/** The editor's text without the remote-cursor name tags and ping notes. */
function sharedText(page: Page) {
  return page.getByTestId("shared-editor").locator(".cm-content").evaluate((root) => [...root.querySelectorAll(".cm-line")].map((line) => {
    const copy = line.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".cm-ySelectionCaret, .cm-ySelectionInfo, .mq-boss-ping-note, .cm-widgetBuffer").forEach((n) => n.remove());
    return (copy.textContent ?? "").replace(/\u2060/g, "");
  }).join("\n"));
}

async function typeAtStart(page: Page, text: string) {
  const content = page.getByTestId("shared-editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("ControlOrMeta+Home");
  // insertText (like a phone keyboard's input) rather than key presses: CodeMirror's Android path reads Enter
  // from DOM changes, which synthetic key events on an emulated phone don't always produce.
  await page.keyboard.insertText(text);
}

test("fight together: shared live editing, cursors, pings, leaving", async ({ browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now() % 100000;
  const [ann, ben] = [`Ana${stamp}`, `Bex${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await partyAtTheGate(a, b, ben);

  // Ann starts the fight from the questline card.
  await a.reload();
  const card = a.getByTestId("party-questline");
  const toggle = card.getByRole("button", { name: /Party questline/ });
  // The card folds itself on phones right after it mounts.
  await expect(card).toContainText("3 of 3 cleared");
  await expect.poll(async () => { if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click(); return toggle.getAttribute("aria-expanded"); }).toBe("true");
  await card.getByRole("button", { name: "⚔ Fight together" }).click();
  const aFight = a.getByTestId("boss-together");
  await expect(aFight).toBeVisible();
  await expect(a.getByTestId("shared-editor").locator(".cm-content")).toContainText("class Solution", { timeout: 15_000 });
  await expect(a.getByTestId("submit-button")).toContainText("Submit Boss · 0 of 1");

  // Ben gets the boss toast and joins.
  const toast = b.getByTestId("boss-toast");
  await expect(toast).toContainText(`${ann} is at the gate`, { timeout: 15_000 });
  await toast.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("boss-together")).toBeVisible();
  await expect(b.getByTestId("shared-editor").locator(".cm-content")).toContainText("class Solution", { timeout: 15_000 });
  await expect(aFight.getByTestId("boss-stamp").filter({ hasText: ben })).toBeVisible({ timeout: 15_000 });
  // Ben's own campaign hasn't cleared the forest quests: the party fight is open to him anyway.
  await expect(b.getByText("This quest is locked.")).toHaveCount(0);

  // Live edits both ways.
  await typeAtStart(a, "# ann was here\n");
  await expect(b.getByTestId("shared-editor").locator(".cm-content")).toContainText("# ann was here", { timeout: 15_000 });
  await typeAtStart(b, "# ben too\n");
  await expect(a.getByTestId("shared-editor").locator(".cm-content")).toContainText("# ben too", { timeout: 15_000 });
  await expect.poll(async () => (await sharedText(a)) === (await sharedText(b)) && (await sharedText(a)).startsWith("# ben too\n# ann was here\nclass Solution"), { timeout: 15_000 }).toBe(true);

  // Ben's cursor carries his name in Ann's editor.
  await expect(a.locator(".cm-ySelectionInfo", { hasText: ben })).toHaveCount(1, { timeout: 15_000 });

  // Ben pings ❓ Help on his line; Ann sees the flag and the note.
  await b.getByRole("button", { name: "❓ Help" }).click();
  await expect(a.locator(".mq-boss-ping-note", { hasText: `${ben}: Help` })).toBeVisible({ timeout: 15_000 });

  const results = await new AxeBuilder({ page: a }).include('[data-testid="boss-together"]').disableRules(["color-contrast"]).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Ben walks away: Ann sees it; Ben is back on the map and can rejoin from the card.
  await b.getByRole("button", { name: "Leave fight" }).click();
  await expect(aFight.getByTestId("boss-stamp").filter({ hasText: ben })).toContainText("left the fight", { timeout: 15_000 });
  await expect(b.getByTestId("boss-together")).toHaveCount(0);
});

test("shared Submit: everyone submits, an edit resets, a failed grade resets, a win pays each fighter once", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now() % 100000;
  const [ann, ben] = [`Ama${stamp}`, `Bim${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await partyAtTheGate(a, b, ben);
  const boss = forest.boss;
  expect((await (await a.request.post("/api/party/boss", { data: { action: "start" } })).json()).result).toBe("ok");
  expect((await (await b.request.post("/api/party/boss", { data: { action: "join" } })).json()).result).toBe("ok");
  for (const p of [a, b]) {
    await p.goto(`/?quest=${boss.id}`);
    await expect(p.getByTestId("boss-together")).toBeVisible({ timeout: 15_000 });
    await expect(p.getByTestId("shared-editor").locator(".cm-content")).toContainText("class Solution", { timeout: 15_000 });
    const intro = p.getByRole("button", { name: /Skip|Begin|Enter|Fight/ }).first();
    if (await intro.isVisible().catch(() => false)) await intro.click();
  }
  const submitA = a.getByTestId("submit-button");
  const submitB = b.getByTestId("submit-button");
  await expect(submitA).toContainText("Submit Boss · 0 of 2", { timeout: 15_000 });

  // The starter code fails: both submit, the server grades once, everyone's Submit resets.
  await submitA.click();
  await expect(submitA).toHaveAttribute("aria-pressed", "true");
  await expect(submitB).toContainText("1 of 2", { timeout: 15_000 });
  await submitB.click();
  await expect(a.getByText(/tests passed\. Everyone's Submit was reset/)).toBeVisible({ timeout: 30_000 });
  await expect(submitA).toHaveAttribute("aria-pressed", "false");

  // Ann writes the solution; Ben sees it.
  await a.getByTestId("shared-editor").locator(".cm-content").click();
  await a.keyboard.press("ControlOrMeta+a");
  await a.keyboard.insertText(boss.solution.code);
  await expect(b.getByTestId("shared-editor").locator(".cm-content")).toContainText(boss.solution.code.split("\n")[1].trim(), { timeout: 15_000 });

  // Ann submits, then Ben edits: Ann's Submit no longer counts.
  await submitA.click();
  await expect(submitB).toContainText("1 of 2", { timeout: 15_000 });
  await b.getByTestId("shared-editor").locator(".cm-content").click();
  await b.keyboard.press("ControlOrMeta+End");
  await b.keyboard.insertText("\n");
  await expect(a.getByText(`${ben} changed the code`)).toBeVisible({ timeout: 15_000 });
  await expect(submitA).toContainText("0 of 2");

  // Both submit the same version: the boss falls.
  await submitA.click();
  await expect(submitB).toContainText("1 of 2", { timeout: 15_000 });
  await submitB.click();
  const won = a.getByTestId("boss-won");
  await expect(won).toContainText("tests passed", { timeout: 30_000 });
  await expect(won).toContainText(`${ann}: boss cleared in their world · +`);
  await expect(won).toContainText(`${ben}: +`);
  await expect(b.getByTestId("boss-won")).toBeVisible({ timeout: 15_000 });

  // Leader's world cleared; Ben got rewards but his own campaign didn't move.
  const annProgress = (await (await a.request.get("/api/progress")).json()).progress;
  const benProgress = (await (await b.request.get("/api/progress")).json()).progress;
  expect(annProgress.cleared[boss.id]).toBe(true);
  expect(benProgress.cleared[boss.id]).toBeUndefined();
  expect(benProgress.rewards.shards).toBeGreaterThanOrEqual(1);

  await won.getByRole("button", { name: "Back to the map" }).click();
  await expect(a.getByTestId("party-questline")).toContainText("Boss defeated", { timeout: 15_000 });
});
