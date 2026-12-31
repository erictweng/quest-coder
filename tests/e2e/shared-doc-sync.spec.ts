import { readFileSync } from "node:fs";
import { type Browser, type BrowserContext, expect, type Page, postRun, test } from "./fixtures";

// Not about stories: quests open straight on the editor.
test.use({ stories: "seen" });

/**
 * Shared-editor sync under concurrent typing: two players in the same document each type ten lines at once and
 * both screens converge within seconds (no update stuck in Yjs's pending set, no row lost by compaction).
 */
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });

const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const [Q1, Q2, Q3] = forest.quests as Array<{ id: string; solution: { code: string } }>;
const LINES = 10;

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

async function befriendAndInvite(a: Page, p: Page, name: string) {
  const code = (await (await p.request.get("/api/friends")).json()).friends.code;
  await a.request.post("/api/friends", { data: { action: "request", code } });
  const incoming = (await (await p.request.get("/api/friends")).json()).friends.incoming;
  await p.request.post("/api/friends", { data: { action: "accept", id: incoming[0].id } });
  const friends = (await (await a.request.get("/api/friends")).json()).friends.friends as Array<{ id: string; name: string }>;
  await a.request.post("/api/party", { data: { action: "invite", friend: friends.find((f) => f.name === name)!.id } });
  const invite = (await (await p.request.get("/api/party")).json()).party.incoming[0].id;
  await p.request.post("/api/party", { data: { action: "join", id: invite } });
}

async function clear(p: Page, q: { id: string; solution: { code: string } }) {
  const run = await (await postRun(p.request, { data: { source: q.solution.code, packSlug: forest.slug, challengeId: q.id, mode: "submit" } })).json();
  expect(run.passed).toBe(true);
}

/** Two players in a boss fight (the party cleared the forest through the API; the leader started the fight). */
async function bossFight(a: Page, b: Page, bName: string) {
  await befriendAndInvite(a, b, bName);
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  await b.request.post("/api/party", { data: { action: "ready", ready: true } });
  await a.request.post("/api/party", { data: { action: "start", mode: "pick" } });
  await a.request.post("/api/party", { data: { action: "pick", quest: Q1.id } });
  await b.request.post("/api/party", { data: { action: "pick", quest: Q2.id } });
  for (const [p, q] of [[a, Q1], [b, Q2], [a, Q3]] as const) {
    await p.request.post("/api/party", { data: { action: "claim", quest: q.id } });
    await clear(p, q);
  }
  expect((await (await a.request.post("/api/party/boss", { data: { action: "start" } })).json()).result).toBe("ok");
  expect((await (await b.request.post("/api/party/boss", { data: { action: "join" } })).json()).result).toBe("ok");
  for (const p of [a, b]) {
    await p.goto(`/?quest=${forest.boss.id}`);
    await expect(p.getByTestId("boss-together")).toBeVisible({ timeout: 15_000 });
    await expect(p.getByTestId("shared-editor").locator(".cm-content")).toContainText("class Solution", { timeout: 15_000 });
    const intro = p.getByRole("button", { name: /Skip|Begin|Enter|Fight/ }).first();
    if (await intro.isVisible().catch(() => false)) await intro.click();
  }
}

/** Ben (owner of Q2) and Cy (helper, Q3 done) in Ben's Assist room. */
async function assistRoom(a: Page, b: Page, bName: string, c: Page, cName: string) {
  await befriendAndInvite(a, b, bName);
  await befriendAndInvite(a, c, cName);
  await a.request.post("/api/party", { data: { action: "region", region: forest.slug } });
  for (const p of [b, c]) await p.request.post("/api/party", { data: { action: "ready", ready: true } });
  expect((await (await a.request.post("/api/party", { data: { action: "start", mode: "pick" } })).json()).result).toBe("ok");
  for (const [p, q] of [[a, Q1], [b, Q2], [c, Q3]] as const) await p.request.post("/api/party", { data: { action: "pick", quest: q.id } });
  await expect.poll(async () => ((await (await a.request.get("/api/party")).json()).party.party.run?.claims ?? []).length, { timeout: 20_000 }).toBe(3);
  await clear(c, Q3);
  expect((await (await c.request.post("/api/party/assist", { data: { action: "join", quest: Q2.id } })).json()).result).toBe("ok");
  for (const p of [b, c]) {
    await p.goto(`/?quest=${Q2.id}`);
    await expect(p.getByTestId("assist-together")).toBeVisible({ timeout: 15_000 });
    await expect(p.getByTestId("shared-editor").locator(".cm-content")).toContainText(/def \w+\(/, { timeout: 15_000 });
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

/** Ten distinct lines, one every ~120 ms (several sync batches), each at the top of the document. */
async function typeLines(page: Page, tag: string) {
  const content = page.getByTestId("shared-editor").locator(".cm-content");
  await content.click();
  for (let i = 0; i < LINES; i += 1) {
    await page.keyboard.press("ControlOrMeta+Home");
    // insertText (like a phone keyboard) rather than key presses: CodeMirror's Android path drops synthetic Enter.
    await page.keyboard.insertText(`# ${tag} line ${i}\n`);
    await page.waitForTimeout(120);
  }
}

async function converge(a: Page, b: Page, tags: [string, string]) {
  await Promise.all([typeLines(a, tags[0]), typeLines(b, tags[1])]);
  const done = Date.now();
  await expect.poll(async () => {
    const [ta, tb] = await Promise.all([sharedText(a), sharedText(b)]);
    if (ta !== tb) return `differ:\n--- ${tags[0]} ---\n${ta}\n--- ${tags[1]} ---\n${tb}`;
    const missing = tags.flatMap((tag) => Array.from({ length: LINES }, (_, i) => `# ${tag} line ${i}`)).filter((line) => !ta.includes(line));
    return missing.length ? `missing: ${missing.join(", ")}` : "same";
  }, { timeout: 5_000, intervals: [250] }).toBe("same");
  test.info().annotations.push({ type: "converged-ms", description: String(Date.now() - done) });
}

test("boss fight: two players typing at once converge on the same 20 lines within 5 s", async ({ browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now() % 100000;
  const [ann, ben] = [`Asy${stamp}`, `Bsy${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  await bossFight(a, b, ben);
  await converge(a, b, ["ann", "ben"]);
});

test("assist room: owner and helper typing at once converge on the same 20 lines within 5 s", async ({ browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now() % 100000;
  const [ann, ben, cy] = [`Asr${stamp}`, `Bsr${stamp}`, `Csr${stamp}`];
  const a = await player(browser, ann);
  const b = await player(browser, ben);
  const c = await player(browser, cy);
  await assistRoom(a, b, ben, c, cy);
  await converge(b, c, ["ben", "cy"]);
});
