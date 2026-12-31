import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { type Browser, type BrowserContext, expect, openCrew, type Page, postRun, test } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

// Players get their own browser contexts; close them after each test so their pages stop polling the server.
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

/** Assist: a player whose quest is done joins a teammate's quest in the shared editor; only the owner submits. */
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const [Q1, Q2, Q3] = forest.quests as Array<{ id: string; title: string; solution: { code: string } }>;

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

/** Ann leads; Ben and Cy join. The forest questline starts with Ann on Q1, Ben on Q2, Cy on Q3. */
async function partyOfThree(a: Page, others: Array<[Page, string]>) {
  for (const [p, name] of others) {
    const code = (await (await p.request.get("/api/friends")).json()).friends.code;
    await a.request.post("/api/friends", { data: { action: "request", code } });
    const incoming = (await (await p.request.get("/api/friends")).json()).friends.incoming;
    await p.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
    const friends = (await (await a.request.get("/api/friends")).json()).friends.friends as Array<{ id: string; name: string }>;
    await a.request.post("/api/party", { data: { action: "invite", friend: friends.find((f) => f.name === name)!.id } });
    const invite = (await (await p.request.get("/api/party")).json()).party.incoming[0].id;
    await p.request.post("/api/party", { data: { action: "join", id: invite } });
  }
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  for (const [p] of others) await p.request.post("/api/party", { data: { action: "ready", ready: true } });
  expect((await (await a.request.post("/api/party", { data: { action: "start", mode: "pick" } })).json()).result).toBe("ok");
  for (const [p, q] of [[a, Q1], [others[0][0], Q2], [others[1][0], Q3]] as const) await p.request.post("/api/party", { data: { action: "pick", quest: q.id } });
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.run?.claims ?? []).length, { timeout: 20_000 }).toBe(3);
  // Let the "Quests assigned" deal finish (it covers the map and opens your quest), so reloads land on the map.
  await expect.poll(async () => {
    const draft = (await (await a.request.get("/api/party")).json()).party.party.draft;
    return !draft || !draft.dealAt || Date.parse(draft.now) >= Date.parse(draft.dealAt) + 4_000;
  }, { timeout: 20_000, intervals: [500] }).toBe(true);
}

async function clear(p: Page, q: { id: string; solution: { code: string } }) {
  const run = await (await postRun(p.request, { data: { source: q.solution.code, packSlug: forest.slug, challengeId: q.id, mode: "submit" } })).json();
  expect(run.passed).toBe(true);
}

/** The questline card folds itself on phones right after it mounts. */
async function questline(page: Page) {
  const card = page.getByTestId("party-questline");
  const toggle = card.getByRole("button", { name: /Party questline/ });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => { if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click(); return toggle.getAttribute("aria-expanded"); }).toBe("true");
  return card;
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
  await page.getByTestId("shared-editor").locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+Home");
  // insertText (like a phone keyboard) rather than key presses: CodeMirror's Android path drops synthetic Enter.
  await page.keyboard.insertText(text);
}

test("assist a teammate: join their editor, live edits both ways, only the owner submits and gets the rewards", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now() % 100000;
  const [ann, ben, cy] = [`Ann${stamp}`, `Ben${stamp}`, `Cyd${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  const c = await player(browser, cy);
  await partyOfThree(a, [[b, ben], [c, cy]]);

  // While your own quest is unfinished there's no Assist.
  await c.reload();
  let card = await questline(c);
  await expect(card.getByRole("button", { name: `Assist ${ann}` })).toHaveCount(0);
  expect((await (await c.request.post("/api/party/assist", { data: { action: "join", quest: Q1.id } })).json()).result).toBe("busy");

  // Cy clears Q3: Assist appears on the others' rows, with the note.
  await clear(c, Q3);
  const cyBefore = (await (await c.request.get("/api/progress")).json()).progress;
  await c.reload();
  card = await questline(c);
  await expect(card.getByRole("button", { name: `Assist ${ann}` })).toBeVisible({ timeout: 15_000 });
  await expect(card.getByRole("button", { name: `Assist ${ben}` })).toBeVisible();
  await expect(card.getByTestId("assist-note")).toHaveText("Your quest is done. Assist a teammate: you join their editor, they keep the Submit and the rewards.");
  await card.getByRole("button", { name: `Assist ${ann}` }).click();

  // Cy's solve screen: the shared editor seeded with Ann's code, Submit off, the helper note.
  const cyRoom = c.getByTestId("assist-together");
  await expect(cyRoom).toBeVisible({ timeout: 15_000 });
  await expect(c.getByTestId("shared-editor").locator(".cm-content")).toContainText(/def \w+\(/, { timeout: 15_000 });
  await expect(c.getByTestId("assist-banner")).toContainText(`Assisting ${ann} · only ${ann} can submit`);
  await expect(c.getByTestId("submit-button")).toBeDisabled();
  await expect(c.getByTestId("submit-button")).toContainText(`Only ${ann} can submit`);
  await expect(c.getByText("This quest is locked.")).toHaveCount(0);

  // Hints and solution are the owner's: their tabs are locked with the reason.
  await c.getByRole("button", { name: "Open quest notebook" }).click();
  const hintsTab = c.getByRole("tab", { name: /Hints/ });
  await expect(hintsTab).toHaveAttribute("aria-disabled", "true");
  await expect(c.getByRole("tab", { name: /Solution/ })).toHaveAttribute("aria-disabled", "true");
  await hintsTab.dispatchEvent("click");
  await expect(c.getByTestId("assist-locked-tab")).toContainText(`Only ${ann} can open hints`);
  await expect(c.getByRole("button", { name: /Reveal/ })).toHaveCount(0);
  await c.getByTestId("quest-notebook").getByRole("button", { name: "Close", exact: true }).click();
  await expect(c.getByTestId("quest-notebook")).toHaveCount(0);

  // Ann opens her quest: the shared editor, with Cy listed as helping.
  await a.goto(`/?quest=${Q1.id}`);
  const annRoom = a.getByTestId("assist-together");
  await expect(annRoom).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("assist-banner")).toContainText(`${cy} is helping`);
  await expect(annRoom.getByTestId("assist-person").filter({ hasText: cy })).toBeVisible();
  await expect(a.getByTestId("submit-button")).toBeEnabled();
  await expect(a.getByRole("button", { name: "Stop sharing" })).toBeVisible();

  // Ben's map: Ann's card says who is helping.
  await b.reload();
  await openCrew(b);
  await expect(b.locator(`[data-testid="party-member"][data-name="${ann}"]`)).toContainText(`Solving Q1 · ${cy} helping`, { timeout: 15_000 });
  await b.keyboard.press("Escape");

  // Live edits both ways, and cursors with names.
  await typeAtStart(a, "# ann here\n");
  await expect(c.getByTestId("shared-editor").locator(".cm-content")).toContainText("# ann here", { timeout: 15_000 });
  await typeAtStart(c, "# cy too\n");
  await expect(a.getByTestId("shared-editor").locator(".cm-content")).toContainText("# cy too", { timeout: 15_000 });
  await expect.poll(async () => (await sharedText(a)) === (await sharedText(c)), { timeout: 15_000 }).toBe(true);
  await expect(a.locator(".cm-ySelectionInfo", { hasText: cy })).toHaveCount(1, { timeout: 15_000 });

  const results = await new AxeBuilder({ page: c }).include('[data-testid="assist-together"]').disableRules(["color-contrast"]).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Ben clears his quest and joins too: two helpers.
  await clear(b, Q2);
  expect((await (await b.request.post("/api/party/assist", { data: { action: "join", quest: Q1.id } })).json()).result).toBe("ok");
  await expect(a.getByTestId("assist-banner")).toContainText(`${cy} & ${ben} are helping`, { timeout: 15_000 });
  const room = (await (await a.request.get("/api/party")).json()).party.party.assists.find((r: { quest: string }) => r.quest === Q1.id);
  expect(room.helpers.map((h: { name: string }) => h.name).sort()).toEqual([ben, cy].sort());

  // Cy writes the solution; Ann submits the shared code.
  await c.getByTestId("shared-editor").locator(".cm-content").click();
  await c.keyboard.press("ControlOrMeta+a");
  await c.keyboard.insertText(Q1.solution.code);
  await expect.poll(async () => (await sharedText(a)).trim() === Q1.solution.code.trim(), { timeout: 15_000 }).toBe(true);
  const runResponse = a.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST");
  await a.getByTestId("submit-button").click();
  const run = await (await runResponse).json();
  expect(run.passed).toBe(true);
  expect(JSON.parse((await runResponse).request().postData() ?? "{}").source.trim()).toBe(Q1.solution.code.trim());

  // The clear and the rewards are Ann's; Cy's are unchanged; the room is gone and the helpers are back.
  const annAfter = (await (await a.request.get("/api/progress")).json()).progress;
  expect(annAfter.cleared[Q1.id]).toBe(true);
  expect(annAfter.rewards.xp).toBeGreaterThan(0);
  const cyAfter = (await (await c.request.get("/api/progress")).json()).progress;
  expect(cyAfter.cleared[Q1.id]).toBeUndefined();
  expect(cyAfter.rewards.xp).toBe(cyBefore.rewards.xp);
  expect(cyAfter.rewards.gold).toBe(cyBefore.rewards.gold);
  await expect.poll(async () => ((await (await c.request.get("/api/party")).json()).party.party.assists ?? []).length, { timeout: 15_000 }).toBe(0);
  await expect(cyRoom).toHaveCount(0, { timeout: 15_000 });
  await expect(c.getByText(`${ann}'s shared editor closed.`)).toBeVisible();
});

test("assist: helper leaves, owner stops sharing", async ({ browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now() % 100000;
  const [ann, ben, cy] = [`Avi${stamp}`, `Bao${stamp}`, `Cai${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  const c = await player(browser, cy);
  await partyOfThree(a, [[b, ben], [c, cy]]);
  await clear(c, Q3);
  expect((await (await c.request.post("/api/party/assist", { data: { action: "join", quest: Q2.id } })).json()).result).toBe("ok");
  for (const [p, q] of [[b, Q2], [c, Q2]] as const) await p.goto(`/?quest=${q.id}`);
  await expect(b.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });
  await expect(c.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });

  // Cy leaves: back on their own copy; Ben's room stays (just him).
  await c.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(c.getByTestId("assist-together")).toHaveCount(0, { timeout: 15_000 });
  await expect(b.getByTestId("assist-person").filter({ hasText: cy })).toHaveCount(0, { timeout: 15_000 });

  // Cy comes back; Ben stops sharing: Cy's editor closes, Ben keeps the shared code in his own editor.
  expect((await (await c.request.post("/api/party/assist", { data: { action: "join", quest: Q2.id } })).json()).result).toBe("ok");
  await c.goto(`/?quest=${Q2.id}`);
  await expect(c.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });
  await typeAtStart(c, "# from cy\n");
  await expect(b.getByTestId("shared-editor").locator(".cm-content")).toContainText("# from cy", { timeout: 15_000 });
  await b.getByRole("button", { name: "Stop sharing" }).click();
  await expect(b.getByTestId("assist-together")).toHaveCount(0, { timeout: 15_000 });
  await expect(b.getByLabel("Python solution editor")).toHaveValue(/# from cy/);
  await expect(c.getByTestId("assist-together")).toHaveCount(0, { timeout: 15_000 });
  await expect(c.getByText(`${ben}'s shared editor closed.`)).toBeVisible();
});

test("what next: after a party clear, assist a teammate, claim the open quest (asks first), replay your own", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now() % 100000;
  const [ann, ben] = [`Ari${stamp}`, `Bel${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  // Two players, three quests: Ann (leader) has Q1, Ben Q2, Q3 stays open.
  const code = (await (await b.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await b.request.get("/api/friends")).json()).friends.incoming;
  await b.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
  const friend = (await (await a.request.get("/api/friends")).json()).friends.friends[0].id;
  await a.request.post("/api/party", { data: { action: "invite", friend } });
  await b.request.post("/api/party", { data: { action: "join", id: (await (await b.request.get("/api/party")).json()).party.incoming[0].id } });
  await b.request.post("/api/party", { data: { action: "ready", ready: true } });
  // Picking the region keeps Ben READY (only START needs it).
  const picked = await (await a.request.post("/api/party", { data: { action: "region", region: forest.slug } })).json();
  expect(picked.party.party.members.find((m: { name: string }) => m.name === ben).ready).toBe(true);
  expect((await (await a.request.post("/api/party", { data: { action: "start", mode: "pick" } })).json()).result).toBe("ok");
  await a.request.post("/api/party", { data: { action: "pick", quest: Q1.id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: Q2.id } });
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.run?.claims ?? []).length, { timeout: 20_000 }).toBe(2);
  await expect.poll(async () => {
    const draft = (await (await a.request.get("/api/party")).json()).party.party.draft;
    return !draft || !draft.dealAt || Date.parse(draft.now) >= Date.parse(draft.dealAt) + 4_000;
  }, { timeout: 20_000, intervals: [500] }).toBe(true);

  // Ann clears Q1 in the UI: the completion card offers every other party quest.
  await a.goto(`/?quest=${Q1.id}`);
  await a.getByLabel("Python solution editor").fill(Q1.solution.code);
  await a.getByTestId("submit-button").click();
  // Submit opens on its animation; the clear (and "What next?") waits for it, so skip.
  await expect(a.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  await a.getByRole("button", { name: "Skip", exact: true }).click();
  const next = a.getByTestId("completion-moment").getByTestId("party-next");
  await expect(next).toBeVisible({ timeout: 30_000 });
  await expect(next.getByRole("button", { name: `Assist ${ben} on Q2` })).toBeVisible({ timeout: 15_000 });
  await expect(next.getByRole("button", { name: "Claim Q3" })).toBeVisible();
  await expect(a.getByRole("button", { name: "Move to next quest" })).toHaveCount(0);

  // The leader assists Ben.
  await next.getByRole("button", { name: `Assist ${ben} on Q2` }).click();
  await expect(a.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId("assist-banner")).toContainText(`Assisting ${ben}`);

  // Claiming the open quest while helping asks first.
  await a.goto("/");
  const card = await questline(a);
  await card.getByRole("button", { name: /Claim Q3/ }).click();
  await expect(card.getByRole("alert")).toContainText(`Claiming Q3 takes you out of ${ben}'s editor.`);
  await card.getByRole("button", { name: "Keep helping" }).click();
  expect(((await (await a.request.get("/api/party")).json()).party.party.assists[0].helpers as Array<{ name: string }>).map((h) => h.name)).toEqual([ann]);
  await card.getByRole("button", { name: /Claim Q3/ }).click();
  await card.getByRole("button", { name: "Claim Q3", exact: true }).click();
  await expect(a.getByLabel("Python solution editor")).toBeVisible({ timeout: 15_000 });
  await expect(a.locator("h2", { hasText: Q3.title })).toBeVisible();
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.assists ?? []).flatMap((r: { helpers: unknown[] }) => r.helpers).length, { timeout: 15_000 }).toBe(0);

  // Back to Q1 from the card: a replay in her own editor, runnable.
  await a.goto("/");
  await (await questline(a)).getByRole("button", { name: "Replay Q1" }).click();
  await expect(a.getByTestId("party-moves-solve")).toContainText("Replaying Q1", { timeout: 15_000 });
  await expect(a.getByLabel("Python solution editor")).toBeVisible();
  await expect(a.getByText("This quest is locked.")).toHaveCount(0);
  await expect(a.getByRole("button", { name: /Run basic/ })).toBeEnabled();
  await expect(a.getByTestId("party-moves-solve").getByRole("button", { name: "Open my quest · Q3" })).toBeVisible();
});
