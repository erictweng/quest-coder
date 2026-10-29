import { expect, openCrew, openMap, type Page, postRun, request as playwrightRequest, skipIntroAndStory, test } from "./fixtures";
import { readFileSync } from "node:fs";

/** Submit opens on its animation and the rewards wait for it: skip straight to them. */
async function skipToRewards(page: Page) {
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible()) await skip.click();
}


const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const path = [...pack.quests, pack.boss];

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Signed in as")).toContainText(name);
}

async function setCode(page: Page, code: string) {
  await page.getByLabel("Python solution editor").fill(code);
}

async function submitAndAdvance(page: Page, challenge: any, final = false) {
  await setCode(page, challenge.solution.code);
  await page.getByRole("button", { name: final ? "Submit Boss" : "Submit all" }).click();
  await skipToRewards(page);
  if (final) {
    // A first boss clear plays the three finale cards instead of the floating panel.
    const finale = page.getByTestId("boss-finale");
    await expect(finale.getByRole("heading", { name: "Boss cleared!" })).toBeVisible();
    await finale.getByRole("button", { name: "Next →" }).click();
    await finale.getByRole("button", { name: "Next →" }).click();
    await finale.getByRole("button", { name: "Return to campaign" }).click();
    await expect(finale).toHaveCount(0);
    return;
  }
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();
  await expect(page.getByText("Quest passed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Move to next quest" }).click();
}

/** Run basic runs in the browser (B1). Blocking Python makes it fall back to the server runner. */
async function blockBrowserPython(page: Page) {
  await page.route("**/pyodide/**", (route) => route.abort());
}

test("trusted Climbing Stairs journey is submit-gated and durable", async ({ page, context }) => {
  await signIn(page, "E2E Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();

  const failureCases = [
    { source: "class Solution:\n    def fib(self, n)\n        return 1", text: /compile_error|syntax/i },
    { source: "class Solution:\n    def fib(self, n):\n        raise Exception('boom')", text: /runtime_error|boom/i },
    { source: "class Solution:\n    def fib(self, n):\n        while True:\n            pass", text: /loop_guard|terminate/i, timeout: 15_000 },
    { source: "import os\nclass Solution:\n    def fib(self, n):\n        return 1", text: /imports are disabled|runtime_error/i }
  ];
  for (const sample of failureCases) {
    await setCode(page, sample.source);
    await page.getByRole("button", { name: "Run basic" }).click();
    await expect(page.getByTestId("result-summary")).toContainText(sample.text, { timeout: sample.timeout ?? 5_000 });
  }

  await setCode(page, "class Solution:\n    def fib(self, n):\n        return 999");
  await page.getByRole("button", { name: "Submit all" }).click();
  // Submit opens on its animation; the case list is one click away.
  await expect(page.getByTestId("submit-moment")).toBeVisible();
  await page.getByRole("button", { name: "View test cases" }).click();
  await expect(page.getByTestId("result-summary")).toContainText("Submit did not clear the quest");
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);

  // A non-terminating Submit must come back classified, not as a gateway timeout.
  await setCode(page, "class Solution:\n    def fib(self, n):\n        while True:\n            pass");
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(page.getByTestId("submit-moment")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "View test cases" }).click();
  await expect(page.getByTestId("result-summary")).toContainText("loop_guard", { timeout: 15_000 });

  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await page.getByRole("button", { name: /quest notebook/i }).click();
  await expect(page.getByRole("button", { name: "Q2" })).toBeDisabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await submitAndAdvance(page, path[0]);
  await expect(page.getByRole("heading", { name: path[1].title })).toBeVisible();
  await submitAndAdvance(page, path[1]);
  await expect(page.getByRole("heading", { name: path[2].title })).toBeVisible();
  await submitAndAdvance(page, path[2]);
  await expect(page.getByRole("heading", { name: pack.boss.title })).toBeVisible();
  await submitAndAdvance(page, pack.boss, true);

  const saved = (await (await context.request.get("/api/progress")).json()).progress;
  expect(Object.keys(saved.cleared).filter((id) => saved.cleared[id])).toHaveLength(4);
  expect(saved.rewards.xp).toBe(300);
  expect(saved.rewards.shards).toBe(1);
  // The boss clear schedules a spaced review on the server, so it survives a reload.
  expect(saved.reviews[pack.slug].bossId).toBe(pack.boss.id);

  await page.reload();
  await expect(page.getByText("Signed in as")).toContainText("E2E Ranger");
  await openCrew(page);
  await page.getByRole("button", { name: "Player card" }).click();
  // The Forest boss plus Hashbury's 9 (the Vault stays hidden until Hashbury's finale): 1 of 10.
  await expect(page.getByText("1/10 bosses defeated").first()).toBeVisible();
  const reloaded = (await (await context.request.get("/api/progress")).json()).progress;
  expect(reloaded.rewards.xp).toBe(300);
  expect(reloaded.reviews[pack.slug].bossId).toBe(pack.boss.id);
});

test("runner unavailable clears stale success and gives retry guidance", async ({ page }) => {
  // Run basic normally runs in the browser; block Python so Run takes the server fallback this test is about.
  await blockBrowserPython(page);
  await signIn(page, "Unavailable Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.route("**/api/run", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Runner service is unavailable. Retry shortly.", code: "runner_unavailable" }) }));
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText(/Runner service is unavailable/)).toBeVisible();
  await expect(page.getByText("Basic checks passed.")).toHaveCount(0);
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
});

test("drafts survive a reload and logging out keeps the save", async ({ page, context }) => {
  // The double-press check below counts server runs, so Run takes the server fallback here.
  await blockBrowserPython(page);
  // The page saves once right after sign-in; let that land before seeding, or it would overwrite the seed.
  const firstSave = page.waitForResponse((response) => response.url().endsWith("/api/progress") && response.request().method() === "PUT");
  await signIn(page, "Draft Ranger");
  await firstSave;
  // Give the save file large drafts for the other quests, so every save from here on is bigger
  // than browsers allow for keepalive requests. Ordinary saves must still go through.
  const padding = "# a long comment line that pads this draft out\n".repeat(480);
  const seeded = await context.request.put("/api/progress", { data: { progress: { savedCode: Object.fromEntries(path.slice(1).map((challenge: any) => [challenge.id, padding])) } } });
  expect(seeded.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText("Signed in as")).toContainText("Draft Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();

  const draft = "def count_routes(n):\n    return 1  # my draft";
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/progress") && response.request().method() === "PUT" && (response.request().postData() ?? "").includes("my draft"));
  await setCode(page, draft);
  const save = await saved;
  expect(save.ok()).toBeTruthy();
  expect((save.request().postData() ?? "").length).toBeGreaterThan(64_000);
  await page.reload();
  // Refresh now stays on /quest/<id> instead of returning Home.
  await expect(page.getByLabel("Python solution editor")).toHaveValue(draft);
  // Give the autosave a chance to (wrongly) write starter code back, then check the server copy.
  await page.waitForTimeout(1_000);
  expect((await (await context.request.get("/api/progress")).json()).progress.savedCode[path[0].id]).toBe(draft);

  // The run shortcut cannot start a second run while one is in flight.
  let runRequests = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/run")) runRequests += 1; });
  const editor = page.getByLabel("Python solution editor");
  await editor.focus();
  await editor.press("ControlOrMeta+Enter");
  await editor.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("result-summary")).toBeVisible();
  expect(runRequests).toBe(1);

  await submitAndAdvance(page, path[0]);
  await page.getByRole("button", { name: "Home" }).click();
  // Log out lives in Profile › Settings (opened from the avatar).
  await page.getByRole("button", { name: "Your profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  // Signing in again on this browser resumes the same save, even under a new name.
  await page.getByLabel("User name").fill("Renamed Ranger");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Signed in as")).toContainText("Renamed Ranger");
  const resumed = (await (await context.request.get("/api/progress")).json()).progress;
  expect(resumed.cleared[path[0].id]).toBe(true);
  expect(resumed.rewards.xp).toBe(15);
  // The second quest is unlocked in the UI and on the server alike.
  await page.getByRole("button", { name: "Quests", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(path[1].title) }).click();
  await setCode(page, path[1].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();
});

test("hints and solutions come from the server", async ({ page, context }) => {
  await signIn(page, "Hint Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await page.getByRole("button", { name: /quest notebook/i }).click();

  // Examples render on separate lines, not with a literal backslash-n.
  const example = page.locator("pre", { hasText: "Input:" }).first();
  await expect(example).toContainText("Output:");
  await expect(example).not.toContainText("\\n");

  const firstHint = path[0].hints[0].text;
  await page.getByRole("tab", { name: "Hints" }).click();
  await expect(page.getByText("Opened 0 of 3")).toBeVisible();
  await expect(page.getByText(firstHint)).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal a hint" }).click();
  await expect(page.getByText(firstHint)).toBeVisible();
  await expect(page.getByText("Opened 1 of 3")).toBeVisible();

  await page.getByRole("tab", { name: "Solution" }).click();
  await expect(page.getByText("Solution is hidden")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  // The replay plays inside the combat log (the generic replay: the staircase is the boss's scene); the notebook stays closed.
  await expect(page.getByTestId("combat-log").getByTestId("replay-view")).toBeVisible();
  await expect(page.getByTestId("combat-log").getByTestId("stairs-scene")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "View test cases" }).click();

  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  // The pack marks hints as free, so the clear still earns the full reward.
  await expect(page.getByTestId("completion-floating-panel")).toContainText("+15 XP");
  expect((await (await context.request.get("/api/progress")).json()).progress.rewards.xp).toBe(15);
  // Submit opened on its animation; go to the case list.
  await page.getByRole("button", { name: "View test cases" }).click();

  // Editing after the run retires the old replay: it can't be viewed again until the code is re-run.
  await setCode(page, "# edited after the run");
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await expect(page.getByText("Previous run.")).toBeVisible();
  await expect(page.getByRole("button", { name: "View Animation" })).toHaveCount(0);
  // Undoing back to exactly the code that ran brings it back.
  await setCode(page, path[0].solution.code);
  await expect(page.getByRole("button", { name: "View Animation" })).toBeVisible();
});

test("delayed initial progress cannot replace code typed while the save loads", async ({ page, context }) => {
  expect((await context.request.post("/api/session", { data: { displayName: "Loading Ranger" } })).ok()).toBeTruthy();
  await context.request.put("/api/progress", { data: { progress: { savedCode: { [path[0].id]: "# server draft" }, savedCodeVersions: { [path[0].id]: 0 } } } });
  const gate = deferred();
  const fetched = deferred();
  await page.route("**/api/progress", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    fetched.resolve();
    await gate.promise;
    await route.fulfill({ response });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, "# typed while loading");
  await fetched.promise;
  gate.resolve();
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await expect(page.getByLabel("Python solution editor")).toHaveValue("# typed while loading");
});

test("delayed hint cannot roll back a newer submit and delayed submit cannot survive logout", async ({ page }) => {
  await signIn(page, "Race Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();

  const hintGate = deferred();
  const hintFetched = deferred();
  await page.route("**/api/progress", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    hintFetched.resolve();
    await hintGate.promise;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: /quest notebook/i }).click();
  await page.getByRole("tab", { name: "Hints" }).click();
  await page.getByRole("button", { name: "Reveal a hint" }).click();
  await hintFetched.promise;
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();
  hintGate.resolve();
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();
  await expect(page.getByTestId("completion-floating-panel")).toContainText("+15 XP");
  await page.unroute("**/api/progress");

  await page.getByRole("button", { name: "Move to next quest" }).click();
  await setCode(page, path[1].solution.code);
  const runGate = deferred();
  const runFetched = deferred();
  await page.route("**/api/run", async (route) => {
    const response = await route.fetch();
    runFetched.resolve();
    await runGate.promise;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Submit all" }).click();
  await runFetched.promise;
  await page.getByRole("button", { name: "Your profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  runGate.resolve();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await expect(page.getByText("Race Ranger")).toHaveCount(0);
});

test("401 cleanup removes profile, help, result, reward and attempt state", async ({ page }) => {
  await signIn(page, "Expired Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();
  await setCode(page, "# invalidate old pass");
  await page.route("**/api/progress", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) })
    : route.continue());
  await page.getByRole("button", { name: /quest notebook/i }).click();
  await page.getByRole("tab", { name: "Hints" }).click();
  await page.getByRole("button", { name: "Reveal a hint" }).click();
  await expect(page.getByText("Your session ended. Sign in again to keep going.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await expect(page.getByText("Expired Ranger")).toHaveCount(0);
  // Earned XP is gone. (Quest notices legitimately show fixed reward labels such as "15 XP" and "210 XP".)
  await expect(page.getByText(/\+15 XP/)).toHaveCount(0);
  await expect(page.getByText("15 XP total")).toHaveCount(0);
  // Signed out: the crew box (profile + party) is gone and the sign-in form is back.
  await expect(page.getByTestId("crew-box")).toHaveCount(0);
  await expect(page.getByLabel("User name")).toBeVisible();
});

test("non-JSON gateway failures show retry guidance instead of parser errors", async ({ page }) => {
  await blockBrowserPython(page);
  await signIn(page, "Gateway Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await page.route("**/api/run", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<html>bad gateway</html>" }));
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("The runner returned an unreadable response. Retry in a moment.")).toBeVisible();
  await expect(page.getByText(/Unexpected token|JSON/i)).toHaveCount(0);
  await page.unroute("**/api/run");
  await page.route("**/api/run", (route) => route.fulfill({ status: 503, body: "" }));
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("The runner returned an unreadable response. Retry in a moment.")).toBeVisible();
});

test("last quest resumes after reload and assisted completion is labeled", async ({ page }) => {
  await signIn(page, "Resume Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await submitAndAdvance(page, path[0]);
  await expect(page.getByRole("heading", { name: path[1].title })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.lastChallengeId).toBe(path[1].id);
  await page.getByRole("button", { name: "Home" }).click();
  await page.reload();
  await expect(page.getByText("Signed in as")).toContainText("Resume Ranger");
  // The bulletin's "Up next" notice and the map both point at the resumed quest.
  await expect(page.getByRole("button", { name: /Up next/ })).toContainText(path[1].title);
  await openMap(page);
  await expect(page.getByRole("button", { name: `${path[1].title}: available` })).toBeVisible();
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByRole("heading", { name: path[1].title })).toBeVisible();

  await page.getByRole("button", { name: /quest notebook/i }).click();
  await page.getByRole("tab", { name: "Solution" }).click();
  await page.getByRole("button", { name: "I want to view the solution" }).click();
  await page.getByRole("button", { name: "Reveal solution" }).click();
  await expect(page.getByText(/Solution revealed/)).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await setCode(page, path[1].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("completion-floating-panel")).toContainText("Solution-assisted clear.");
});

test("Quest Notebook floats over the page and you can keep coding while it is open", async ({ page }) => {
  await signIn(page, "Keyboard Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const editor = page.getByLabel("Python solution editor");
  const before = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, top: document.querySelector("[data-testid=code-surface]")!.getBoundingClientRect().top }));
  const toggle = page.getByRole("button", { name: "Open quest notebook" });
  await toggle.focus();
  await toggle.press("Enter");
  const dialog = page.getByRole("dialog", { name: path[0].title });
  await expect(dialog).toBeVisible();
  // The notebook is a layer on top: the page doesn't grow or move.
  await expect(dialog).toHaveCSS("position", "fixed");
  const after = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, top: document.querySelector("[data-testid=code-surface]")!.getBoundingClientRect().top }));
  expect(after).toEqual(before);
  await expect(dialog).toHaveAttribute("aria-modal", "false");
  await expect(page.locator('section[aria-label="Code editor"]')).not.toHaveAttribute("inert", "");

  // Tabs: Question → Notes (no Animation tab; the replay lives in the combat log).
  const question = page.getByRole("tab", { name: "Question" });
  await expect(question).toBeFocused();
  await expect(page.getByRole("tab")).toHaveText(["Question", "Notes", "Hints", "Solution", "Log"]);
  await question.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");

  // Move the notebook off the editor, then keep coding with it open.
  const binding = page.getByTestId("notebook-binding");
  const box = (await binding.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await editor.click({ position: { x: 40, y: 20 } });
  await page.keyboard.type("# still coding");
  await expect(editor).toHaveValue(/# still coding/);
  await expect(dialog).toBeVisible();

  // Escape inside the notebook closes it and returns focus to the toggle.
  await page.getByRole("tab", { name: "Notes" }).focus();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open quest notebook" })).toBeFocused();
});

test("Quest Notebook drags by its binding, resizes from the dog-ear, and remembers its place", async ({ page }) => {
  await signIn(page, "Notebook Carrier");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const notebook = page.getByTestId("quest-notebook");
  const start = (await notebook.boundingBox())!;
  // A tall journal carries its index tabs down the right edge.
  await expect(page.getByRole("tablist", { name: "Quest notebook tabs" })).toHaveAttribute("data-layout", "side");

  const binding = page.getByTestId("notebook-binding");
  const handle = (await binding.boundingBox())!;
  await page.mouse.move(handle.x + 120, handle.y + 12);
  await page.mouse.down();
  await page.mouse.move(handle.x + 120 - 300, handle.y + 12 + 40, { steps: 6 });
  await page.mouse.up();
  const moved = (await notebook.boundingBox())!;
  expect(Math.round(moved.x)).toBe(Math.round(start.x) - 300);
  expect(Math.round(moved.y)).toBe(Math.round(start.y) + 40);

  // Clicking a tab is not a drag.
  await page.getByRole("tab", { name: "Hints" }).click();
  expect((await notebook.boundingBox())!.x).toBe(moved.x);

  // The dog-ear can't shrink it below 320 × 280.
  const grip = (await page.getByTestId("notebook-resize").boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x - 2000, grip.y - 2000, { steps: 6 });
  await page.mouse.up();
  const small = (await notebook.boundingBox())!;
  expect(Math.round(small.width)).toBe(320);
  expect(Math.round(small.height)).toBe(280);
  // Too short for side tabs: they become a row on the page, all still reachable.
  await expect(page.getByRole("tablist", { name: "Quest notebook tabs" })).toHaveAttribute("data-layout", "row");
  await expect(page.getByRole("tab")).toHaveCount(5);

  // Keyboard: Shift+ArrowRight on the resize grip grows it by 64px.
  await page.getByRole("button", { name: /Resize notebook/ }).press("Shift+ArrowRight");
  expect(Math.round((await notebook.boundingBox())!.width)).toBe(384);

  // Dragging it far away leaves the binding reachable.
  const binding2 = (await binding.boundingBox())!;
  await page.mouse.move(binding2.x + 60, binding2.y + 12);
  await page.mouse.down();
  await page.mouse.move(-3000, binding2.y + 12, { steps: 6 });
  await page.mouse.up();
  const parked = (await notebook.boundingBox())!;
  expect(Math.round(parked.x + parked.width)).toBe(48);

  // Back on screen, then it comes back at the same place and size after a reload.
  await page.getByRole("button", { name: /Move notebook/ }).focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("Shift+ArrowRight");
  const kept = (await notebook.boundingBox())!;
  // Wait until the server actually holds this spot (a fixed sleep was flaky on slow CI machines).
  const width = await page.evaluate(() => window.innerWidth);
  await expect.poll(async () => {
    const saved = await page.evaluate(async () => (await (await fetch("/api/progress")).json()).progress?.notebookLayout ?? null);
    return saved ? Math.round(saved.x * width) : null;
  }, { timeout: 10_000 }).toBe(Math.round(kept.x));
  await page.reload();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const restored = (await page.getByTestId("quest-notebook").boundingBox())!;
  expect(Math.abs(restored.x - kept.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.y - kept.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.width - kept.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.height - kept.height)).toBeLessThanOrEqual(2);
});

test("Notes save to the account and come back on another device", async ({ page, browser }) => {
  await signIn(page, "Note Taker");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  await page.getByRole("tab", { name: "Notes" }).click();
  const notes = page.getByLabel(`Notes for ${path[0].title}`);
  await notes.fill("base case first: ways(0) = ways(1) = 1");
  await expect(page.getByTestId("notes-status")).toHaveText("Saved to your account");

  // A fresh browser with the same account (cookies only, no local storage) is "another device".
  const { cookies } = await page.context().storageState();
  const other = await browser.newContext({ storageState: { cookies, origins: [] } });
  const second = await other.newPage();
  await second.goto("/");
  await second.getByRole("button", { name: "Continue Last Quest" }).click();
  await second.getByRole("button", { name: "Open quest notebook" }).click();
  await second.getByRole("tab", { name: "Notes" }).click();
  await expect(second.getByLabel(`Notes for ${path[0].title}`)).toHaveValue("base case first: ways(0) = ways(1) = 1");
  await other.close();
});

test("on a phone the notebook fills the screen and keeps focus until it is closed", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, "Phone Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  // Pip's story opens first; on a phone it covers the page until it is skipped or done.
  await skipIntroAndStory(page);
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  const dialog = page.getByRole("dialog", { name: path[0].title });
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  const box = (await dialog.boundingBox())!;
  expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(page.getByTestId("notebook-resize")).toHaveCount(0);
  await expect(page.locator('section[aria-label="Code editor"]')).toHaveAttribute("inert", "");
  for (let index = 0; index < 12; index += 1) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await context.close();
});

test("runner boundary fails closed and hides submit fixtures", async ({ request }) => {
  const run = { source: path[0].solution.code, packSlug: pack.slug, challengeId: path[0].id };
  const unauthorized = await request.post("http://127.0.0.1:8788/v1/runs", { data: { ...run, source: "pass", mode: "run" } });
  expect(unauthorized.status()).toBe(401);

  // Without a session the app refuses before anything is executed.
  const anonymous = await playwrightRequest.newContext({ baseURL: "http://localhost:3170" });
  expect((await anonymous.post("/api/run", { data: { ...run, mode: "run" } })).status()).toBe(401);
  expect((await anonymous.post("/api/progress", { data: { action: "open_solution", challengeId: path[0].id } })).status()).toBe(401);
  await anonymous.dispose();

  // The browser pack carries no solutions, hint text or hidden cases.
  const publicPack = await (await request.get(`/api/packs/${pack.slug}`)).text();
  for (const challenge of path) {
    expect(publicPack).not.toContain(JSON.stringify(challenge.solution.code).slice(1, -1));
    expect(publicPack).not.toContain(challenge.hints[0].text);
    expect(challenge.tests.submit).toBeUndefined();
  }

  const session = await request.post("/api/session", { data: { displayName: "Boundary Test" } });
  expect(session.ok()).toBeTruthy();
  await request.put("/api/progress", { data: { progress: { cleared: { [path[0].id]: true }, rewards: { xp: 999999, shards: 99, grants: [] }, savedCode: {} } } });
  const protectedProgress = (await (await request.get("/api/progress")).json()).progress;
  expect(protectedProgress.cleared[path[0].id]).not.toBe(true);
  expect(protectedProgress.rewards.xp).toBe(0);

  // A quest the player has not reached is practice (Hashbury addendum 1): graded, but nothing is credited.
  const beforeLocked = (await (await request.get("/api/progress")).json()).progress;
  const locked = await request.post("/api/run", { data: { source: path[1].solution.code, packSlug: pack.slug, challengeId: path[1].id, mode: "submit" } });
  expect(locked.status()).toBe(200);
  const lockedBody = await locked.json();
  expect(lockedBody).toMatchObject({ passed: true, practice: true, reward: null, missing: [path[0].id] });
  const afterLocked = (await (await request.get("/api/progress")).json()).progress;
  expect(afterLocked.cleared).toEqual(beforeLocked.cleared);
  expect(afterLocked.rewards).toEqual(beforeLocked.rewards);
  const bad = await request.post("/api/run", { data: { ...run, challengeId: "../../etc/passwd", mode: "submit" } });
  expect(bad.status()).toBe(400);
  // The client can no longer tell the server how much help it used.
  const claimed = await request.post("/api/run", { data: { ...run, mode: "submit", solutionAssisted: false } });
  expect(claimed.status()).toBe(400);

  // Hidden-case errors keep their kind but never echo text produced by the submission, except the first failed
  // case: Submit replays it, so that one case is shown in full.
  const leaky = await request.post("/api/run", { data: { ...run, source: "class Solution:\n    def fib(self, n):\n        raise ValueError('leak-' + str(n))", mode: "submit" } });
  const leakyPayload = await leaky.json();
  expect(leakyPayload.status).toBe("runtime_error");
  expect(leakyPayload.cases[0].revealed).toBe(true);
  expect(leakyPayload.cases.length).toBeGreaterThan(1);
  expect(JSON.stringify(leakyPayload.cases.slice(1))).not.toContain("leak-");

  // Help for a quest the player has not reached is practice help: shown, free, and nothing is stored (round 3).
  const lockedHelp = await request.post("/api/progress", { data: { action: "open_solution", challengeId: path[1].id } });
  expect(lockedHelp.status()).toBe(200);
  const lockedHelpBody = await lockedHelp.json();
  expect(lockedHelpBody).toMatchObject({ practice: true, missing: [path[0].id] });
  expect(lockedHelpBody.revealed.solutions[path[1].id]).toBe(path[1].solution.code);
  const afterHelp = (await (await request.get("/api/progress")).json()).progress;
  expect(afterHelp.solutionOpened?.[path[1].id] ?? false).toBeFalsy();
  expect(afterHelp.cleared).toEqual(beforeLocked.cleared);

  // A submission returning a non-finite number is graded, not turned into a gateway error.
  const infinite = await request.post("/api/run", { data: { ...run, source: "class Solution:\n    def fib(self, n):\n        return float('inf')", mode: "run" } });
  expect(infinite.status()).toBe(200);
  expect((await infinite.json()).status).toBe("wrong_answer");

  const opened = await (await request.post("/api/progress", { data: { action: "open_solution", challengeId: path[0].id } })).json();
  expect(opened.revealed.solutions[path[0].id]).toBe(path[0].solution.code);

  const submit = await request.post("/api/run", { data: { ...run, mode: "submit" } });
  expect(submit.ok()).toBeTruthy();
  const payload = await submit.json();
  expect(payload.cases.every((item: any) => item.caseId.startsWith("hidden-") && item.expected === null && Object.keys(item.arguments).length === 0)).toBeTruthy();
  expect(payload.reward.xp).toBe(8);
  // Gold and skill XP are scaled by the same solution-assisted multiplier as XP.
  expect(payload.reward).toMatchObject({ gold: 3, shards: 0, skill: "dynamic-programming", skillXp: 8 });
  expect(payload.progress.rewards).toMatchObject({ gold: 3, skills: { "dynamic-programming": 8 } });
  expect(payload.progress.rewards.xp).toBe(8);
  const repeated = await request.post("/api/run", { data: { ...run, mode: "submit" } });
  expect(repeated.ok()).toBeTruthy();
  expect((await repeated.json()).reward).toBeNull();
  expect((await (await request.get("/api/progress")).json()).progress.rewards.xp).toBe(8);
});

test("Google sign-in is hidden and fails closed without Supabase, and auth errors are shown once", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveCount(0);

  await page.goto("/auth/google");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Google sign-in is not available on this server.")).toBeVisible();

  await page.goto("/auth/callback?error=access_denied&error_description=cancelled");
  await expect(page.getByText("Google sign-in was cancelled.")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await page.reload();
  await expect(page.getByText("Google sign-in was cancelled.")).toHaveCount(0);
});

test("Supabase mode offers only Sign in with Google, with no email form", async ({ page }) => {
  await page.route("**/api/session", (route) => route.request().method() === "GET"
    ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false, provider: "supabase" }) })
    : route.continue());
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  const google = page.getByRole("link", { name: "Sign in with Google" });
  await expect(google).toHaveCount(1);
  await expect(google).toHaveAttribute("href", "/auth/google");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveCount(1);
  await expect(page.getByTestId("signed-out-prompt")).toContainText("Sign in with Google");
});

test("app JSON endpoints reject oversized bodies", async ({ request }) => {
  const session = await request.post("/api/session", { data: { displayName: "Size Boundary" } });
  expect(session.ok()).toBeTruthy();
  const oversizedRun = await request.post("/api/run", {
    headers: { "content-type": "application/json" },
    data: JSON.stringify({ source: "x".repeat(30_000), packSlug: pack.slug, challengeId: path[0].id, mode: "run" })
  });
  expect(oversizedRun.status()).toBe(413);
  const oversizedProgress = await request.put("/api/progress", {
    headers: { "content-type": "application/json" },
    data: JSON.stringify({ progress: { savedCode: { huge: "x".repeat(1_000_100) } } })
  });
  expect(oversizedProgress.status()).toBe(413);
});

test("the design style tile is not served by the production build", async ({ page }) => {
  const response = await page.goto("/styleguide");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Quest Coder", level: 1 })).toHaveCount(0);
});

test("town hub: notices open quests, locks are explained, and the character sheet levels up", async ({ page }) => {
  await signIn(page, "Hub Ranger");
  await openCrew(page);
  await page.getByRole("button", { name: "Player card" }).click();
  const sheet = page.getByTestId("character-sheet");
  await expect(sheet).toContainText("Level 1 · Squire");
  await expect(sheet).toContainText("0/10 bosses defeated");
  await page.keyboard.press("Escape");
  await openMap(page);

  // The map's locked boss gate explains how to open it.
  const map = page.getByRole("region", { name: "World map" });
  await map.getByRole("button", { name: `${pack.boss.title}: boss gate locked` }).click();
  await expect(page.getByTestId("map-card")).toContainText("Locked: Clear all 3 quests to open the gate");
  await page.getByRole("button", { name: "Close map card" }).click();

  // The quest board lives on the bulletin under the map: roll the map away first.
  await page.getByRole("link", { name: "Skip to Quest Bulletin" }).press("Enter");
  const board = page.getByRole("region", { name: "Quest board" });
  // Quest 2 and the boss are locked, show the word "Locked" and explain why.
  await expect(board.getByRole("button", { name: new RegExp(path[1].title) })).toBeDisabled();
  await expect(board.getByRole("button", { name: new RegExp(path[1].title) })).toContainText("Locked");
  await expect(board.getByRole("button", { name: /Boss encounter/ })).toBeDisabled();
  await expect(board.getByRole("button", { name: /Boss encounter/ })).toContainText("Clear all 3 quests to open the gate");

  // The available notice opens its quest; clearing it unlocks the next notice and adds XP.
  await board.getByRole("button", { name: new RegExp(path[0].title) }).click();
  await expect(page.getByRole("heading", { name: path[0].title })).toBeVisible();
  await submitAndAdvance(page, path[0]);
  await page.getByRole("button", { name: "Quest Coder home" }).click();
  await page.getByRole("link", { name: "Skip to Quest Bulletin" }).press("Enter");
  await expect(board.getByRole("button", { name: new RegExp(path[0].title) })).toContainText("Cleared");
  await expect(board.getByRole("button", { name: new RegExp(path[1].title) })).toBeEnabled();
  await openCrew(page);
  await page.getByRole("button", { name: "Player card" }).click();
  await expect(sheet).toContainText(`${path[0].rewards.xp} XP total`);
  await page.keyboard.press("Escape");

  // The map's region sign opens the region's card, which links to the region page.
  await openMap(page); // Home is bulletin-first: pull the map down again
  await map.getByRole("button", { name: new RegExp(pack.title) }).click();
  await page.getByTestId("map-card").getByRole("button", { name: "Open campaign" }).click();
  await expect(page.getByTestId("campaign-detail")).toContainText(pack.title);
});

test("solve screen fills a wide browser edge to edge and the editor fills the height", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await signIn(page, "Wide Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const layout = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const rect = (el: Element | null) => el!.getBoundingClientRect();
    const header = rect(document.querySelector("header"));
    const panel = rect(document.querySelector('[aria-label="Code editor"]'));
    const editor = rect(document.querySelector("textarea"));
    return { vw, vh: window.innerHeight, headerWidth: header.width, panelWidth: panel.width, editorBottom: editor.bottom, overflow: document.documentElement.scrollWidth - vw };
  });
  expect(layout.overflow).toBe(0);
  expect(layout.headerWidth).toBeGreaterThan(layout.vw - 40);
  expect(layout.panelWidth).toBeGreaterThan(layout.vw - 40);
  expect(layout.editorBottom).toBeGreaterThan(layout.vh - 80);
});

test("an idle solve screen stops saving once the draft is stored", async ({ page }) => {
  await signIn(page, "Idle Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, "# idle draft\n");
  await page.waitForTimeout(2_000);
  let saves = 0;
  page.on("request", (request) => { if (request.method() === "PUT" && request.url().includes("/api/progress")) saves += 1; });
  await page.waitForTimeout(3_000);
  expect(saves).toBe(0);
});

test("solve screen keeps a plain monospace editor inside the game frame", async ({ page }) => {
  await signIn(page, "Frame Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const editor = page.getByLabel("Python solution editor");
  await expect(editor).toBeVisible();
  await expect(page.getByTestId("solve-hud")).toContainText("Lv 1");
  const styles = await editor.evaluate((element) => {
    const surface = element.closest("[data-testid=code-surface]") as HTMLElement;
    const own = getComputedStyle(element);
    return { font: own.fontFamily, editorImage: own.backgroundImage, surfaceImage: getComputedStyle(surface).backgroundImage };
  });
  expect(styles.font).toMatch(/mono/i);
  expect(styles.font).not.toMatch(/pixelify/i);
  expect(styles.editorImage).toBe("none");
  expect(styles.surfaceImage).toBe("none");
  // Every case in the combat log has a pass/fail word, not just a colour.
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  for (const row of await page.getByTestId("case-row").all()) await expect(row).toContainText(/passed|wrong_answer|error|guard|budget|read/);
});

test("combat log replays in place, lines up with the action bar, and resizes horizontally", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, "Resize Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const log = page.getByTestId("combat-log");
  const actions = page.getByRole("group", { name: "Quest actions" });
  await expect(log).toBeVisible();

  // The log's top edge matches the action bar panel above the editor.
  const logTop = (await log.boundingBox())!.y;
  const barTop = (await actions.locator("xpath=..").boundingBox())!.y;
  expect(Math.abs(logTop - barTop)).toBeLessThanOrEqual(2);

  // View Animation swaps the log to the replay without opening the notebook.
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(log.getByTestId("replay-view")).toBeVisible();
  await expect(page.getByTestId("editor-replay-line")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open quest notebook" })).toHaveAttribute("aria-expanded", "false");
  await log.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "View test cases" }).click();
  await expect(log.getByTestId("cases-panel")).toBeVisible();

  // Dragging the handle widens the log and narrows the editor; nothing moves vertically.
  const handle = page.getByRole("separator", { name: "Resize editor and combat log" });
  const editor = page.getByLabel("Python solution editor");
  const before = { log: (await log.boundingBox())!, editor: (await editor.boundingBox())! };
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 200, grip.y + grip.height / 2 + 120, { steps: 8 });
  await page.mouse.up();
  const after = { log: (await log.boundingBox())!, editor: (await editor.boundingBox())! };
  expect(after.log.width).toBeGreaterThan(before.log.width + 150);
  expect(after.editor.width).toBeLessThan(before.editor.width - 150);
  expect(after.log.y).toBeCloseTo(before.log.y, 0);
  expect(after.editor.height).toBeCloseTo(before.editor.height, 0);

  // Keyboard: arrows resize, the editor never drops below 45% of the row.
  await handle.focus();
  await handle.press("End");
  expect(Number(await handle.getAttribute("aria-valuenow"))).toBe(288);
  await handle.press("ArrowLeft");
  expect(Number(await handle.getAttribute("aria-valuenow"))).toBe(320);
  await handle.press("Home");
  const widest = Number(await handle.getAttribute("aria-valuenow"));
  expect((await editor.boundingBox())!.width).toBeGreaterThan(widest * 0.6);

  // The chosen width survives a reload.
  await page.reload();
  await expect(page.getByRole("separator", { name: "Resize editor and combat log" })).toHaveAttribute("aria-valuenow", String(widest));
});

test("replay highlights the current line inside the editor, and editing pauses it until the next run", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page, "Trace Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  // 60 comment lines push the executed code well below the fold, so the editor has to scroll to it.
  const padded = "# note\n".repeat(60) + path[0].solution.code;
  const firstCodeLine = 61;
  await setCode(page, padded);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  const editor = page.getByLabel("Python solution editor");
  await editor.evaluate((element) => { element.scrollTop = 0; });
  await page.getByRole("button", { name: "View Animation" }).click();

  const log = page.getByTestId("combat-log");
  const bar = page.getByTestId("editor-replay-line");
  const status = page.getByTestId("editor-replay-status");
  // No separate Line movement panel: the editor is the trace.
  await expect(log.getByText("Line movement")).toHaveCount(0);
  await expect(bar).toBeVisible();

  const lineOf = async () => Number(await bar.getAttribute("data-line"));
  await log.getByRole("button", { name: "Step" }).click();
  await log.getByRole("button", { name: "Step" }).click();
  const stepped = await lineOf();
  expect(stepped).toBeGreaterThanOrEqual(firstCodeLine);
  await expect(status).toContainText(`line ${stepped}`);

  // The highlighted line is scrolled into view and sits on that line of text.
  const box = (await editor.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  expect(await editor.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(barBox.y).toBeGreaterThanOrEqual(box.y - 1);
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(box.y + box.height + 1);
  const textAtBar = await editor.evaluate((element, line) => (element as HTMLTextAreaElement).value.split("\n")[line - 1], stepped);
  expect(textAtBar.trim().length).toBeGreaterThan(0);
  expect(textAtBar.startsWith("# note")).toBe(false);

  // Back moves the highlight with the cursor.
  await log.getByRole("button", { name: "⏮" }).click();
  await expect(status).toBeVisible();
  const atStart = await lineOf();
  // The last step (the return) has no line of its own; the last line that ran stays highlighted.
  await log.getByRole("button", { name: "⏭" }).click();
  expect(await lineOf()).toBeGreaterThanOrEqual(firstCodeLine);
  await log.getByRole("button", { name: "⏮" }).click();
  expect(await lineOf()).toBe(atStart);

  // Typing pauses the replay: the highlight and the scene go away until the code is run again.
  await log.getByRole("button", { name: "Play" }).click();
  await editor.press("End");
  await editor.pressSequentially("  # tweak");
  await expect(bar).toHaveCount(0);
  await expect(log.getByTestId("replay-paused")).toContainText("Run again");
  await expect(log.getByTestId("replay-view")).toHaveCount(0);

  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(bar).toBeVisible();
});

test("a clear announces its rewards in pop-ups that fade on their own", async ({ page, context }) => {
  await signIn(page, "Loot Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);

  const toasts = page.getByTestId("reward-toast");
  await expect(toasts).toHaveCount(3);
  await expect(toasts.nth(0)).toContainText("+15 XP");
  await expect(toasts.nth(1)).toContainText("+15 Dynamic Programming XP");
  await expect(toasts.nth(2)).toContainText("+5 Gold");
  await expect(toasts.nth(2)).toHaveAttribute("data-phase", /in|hold/);
  // Screen readers get one sentence; the pop-ups themselves are decorative.
  await expect(page.getByRole("status").filter({ hasText: "Rewards: +15 XP, +15 Dynamic Programming XP, +5 Gold." })).toHaveCount(1);
  await expect(page.getByTestId("reward-toasts")).toHaveAttribute("aria-hidden", "true");
  // The "Quest passed" panel (with the next-quest button) stays alongside them.
  await expect(page.getByTestId("completion-floating-panel")).toContainText("+15 XP · +5 Gold");

  // They leave without any click.
  await expect(page.getByTestId("reward-toasts")).toHaveCount(0, { timeout: 7_000 });
  await expect(page.getByTestId("completion-floating-panel")).toBeVisible();

  const progress = (await (await context.request.get("/api/progress")).json()).progress;
  expect(progress.rewards).toMatchObject({ xp: 15, gold: 5, shards: 0, skills: { "dynamic-programming": 15 } });

  // The top bar shows the Gold balance.
  await page.goto("/");
  await expect(page.getByTestId("top-bar")).toContainText(/Gold\s*5/);
});

test("reward pop-ups don't slide under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Calm Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await setCode(page, path[0].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  const first = page.getByTestId("reward-toast").first();
  await expect(first).toBeVisible();
  const motion = await first.evaluate((element) => ({ transform: getComputedStyle(element).transform, transition: getComputedStyle(element).transitionDuration }));
  expect(motion.transform).toBe("none");
  expect(parseFloat(motion.transition)).toBeLessThan(0.01);
});

test("big moments: level-up pop-up, first-time boss intro, and the three boss finale cards", async ({ page }) => {
  await signIn(page, "Finale Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const banner = page.getByTestId("level-up-toast");

  // Quests 1 and 2 (15 + 30 XP) stay in Lv 1: no banner.
  await submitAndAdvance(page, path[0]);
  await submitAndAdvance(page, path[1]);
  await expect(banner).toHaveCount(0);

  // Quest 3 (+45 = 90 XP) reaches Lv 2: the banner follows the pop-ups, then fades by itself.
  await setCode(page, path[2].solution.code);
  await page.getByRole("button", { name: "Submit all" }).click();
  await skipToRewards(page);
  await expect(page.getByTestId("reward-toast").first()).toBeVisible();
  await expect(banner).toContainText("Level up! Lv 2 · Apprentice", { timeout: 3_000 });
  await expect(banner).toContainText("Next: Journeyman at 140 XP");
  // It sits bottom-right, like a reward pop-up, not across the top.
  const box = (await banner.locator(".mq-loot").boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x + box.width).toBeGreaterThan(viewport.width - 40);
  expect(box.y).toBeGreaterThan(viewport.height / 2);
  await expect(banner).toHaveCount(0, { timeout: 8_000 });
  await page.getByRole("button", { name: "Move to next quest" }).click();

  // Old Bramblehorn shows LeetCode 70 word for word (presentation "interactive", Eric 2026-10-29): no story strip and no
  // boss intro card, and the editor is usable straight away.
  const intro = page.getByTestId("story-strip");
  await expect(page.getByTestId("combat-log").getByTestId("lc-statement")).toContainText("70. Climbing Stairs");
  await page.waitForTimeout(500);
  await expect(intro).toHaveCount(0);
  await expect(page.getByTestId("boss-intro")).toHaveCount(0);
  const editor = page.getByLabel("Python solution editor");
  await editor.click();
  await editor.pressSequentially("# ready");
  await expect(editor).toHaveValue(/# ready/);
  await expect(editor).toBeFocused();

  // Leaving and coming back doesn't bring an intro either.
  await page.getByRole("button", { name: /home/i }).first().click();
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByRole("button", { name: "Submit Boss" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(intro).toHaveCount(0);
  await expect(page.getByTestId("boss-intro")).toHaveCount(0);

  // First boss clear: three cards, no small pop-ups and no separate banner.
  await setCode(page, pack.boss.solution.code);
  await page.getByRole("button", { name: "Submit Boss" }).click();
  await skipToRewards(page);
  const finale = page.getByTestId("boss-finale");
  await expect(finale.getByRole("heading", { name: "Boss cleared!" })).toBeVisible();
  await expect(finale).toContainText("Old Bramblehorn defeated!");
  await expect(finale).toContainText("4/4 quests");
  // Solo clears get the region's fireworks too (forest: leaves + fireflies), unless the player prefers reduced motion.
  const reduced = await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (reduced) await expect(page.getByTestId("fireworks")).toHaveCount(0);
  else await expect(page.getByTestId("fireworks")).toHaveAttribute("data-theme", "forest");
  await expect(finale.getByRole("button", { name: "Next →" })).toBeFocused();
  await expect(page.getByTestId("reward-toast")).toHaveCount(0);
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await finale.getByRole("button", { name: "Next →" }).click();

  await expect(finale.getByRole("heading", { name: "Rewards" })).toBeVisible();
  // One scroll, one written line per reward, each with its icon.
  await expect(finale.locator(".mq-scroll .mq-ledger")).toHaveCount(1);
  await expect(finale.locator(".mq-ledger__icon svg")).toHaveCount(5);
  await expect(finale.locator(".mq-loot")).toHaveCount(0);
  const loot = finale.getByRole("list", { name: "Rewards earned" }).getByRole("listitem");
  await expect(loot).toHaveText([/Level up.*Lv 4 · Adept/, /Gold.*\+100/, /Shard.*\+1/, /Experience.*\+300 XP/, /Dynamic Programming skill.*\+300 XP/]);
  await expect(banner).toHaveCount(0);

  // Escape jumps to the last card.
  await page.keyboard.press("Escape");
  // Hashbury is released, so the Forest is a side quest: its boss opens no region; the Vault waits on Hashbury's finale.
  await expect(finale.getByRole("heading", { name: "Side quest" })).toBeVisible();
  await expect(finale.getByTestId("finale-side-quest")).toContainText("the Spun Vault opens after The Flooded Stepping Stones.");
  await expect(finale.getByTestId("finale-next-region")).toHaveCount(0);
  await finale.getByRole("button", { name: "Return to campaign" }).click();
  await expect(finale).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Binary Search: The Spun Vault" })).toHaveCount(0);
});

/** The castle staircase is the boss's scene (the quests teach recursion, the ledger and root rows on other problems). */
async function openBoss(page: Page) {
  for (const item of pack.quests) {
    const response = await postRun(page.request, { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
    expect((await response.json()).passed, item.id).toBe(true);
  }
  await page.goto(`/?quest=${pack.boss.id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
}

const RECURSIVE_BOSS = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        if n <= 1:\n            return 1\n        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n";

test("castle staircase replays the real run: split knights for recursion, and it fails where the code fails", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Stairs Ranger");
  await openBoss(page);
  const log = page.getByTestId("combat-log");
  const scene = log.getByTestId("stairs-scene");

  // Correct recursive solution (the boss replays n = 10).
  await setCode(page, RECURSIVE_BOSS);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(scene).toHaveAttribute("data-mode", "recursion");
  await expect(scene.getByTestId("stairs-knight")).toBeVisible();
  // Step until the first merge: 1 + 1 = 2 on step 2.
  for (let i = 0; i < 120 && !(await scene.getByTestId("stairs-merge").isVisible()); i += 1) await log.getByRole("button", { name: "Step" }).click();
  await expect(scene.getByTestId("stairs-merge")).toHaveText("1 + 1 = 2");
  await expect(scene.getByTestId("stair-2")).toHaveAttribute("data-value", "2");
  // The call tree names the call that just finished and where its answer goes.
  await expect(scene.getByTestId("stairs-caption")).toContainText("climbStairs(2) returns 1 + 1 = 2 → back up to climbStairs(3).");
  await expect(scene.getByTestId("call-coin")).toHaveText("2");
  await expect(scene.getByTestId("call-node").first()).toContainText("climbStairs(10)");
  await expect(scene.getByTestId("call-node").first()).toHaveAttribute("data-status", "waiting");

  // Playing paces the climb (about 20 s in total), so it is not over after a second.
  await log.getByRole("button", { name: "⏮" }).click();
  await log.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(1_000);
  await expect(scene.getByTestId("stairs-outcome")).toHaveCount(0);
  await log.getByRole("button", { name: "Pause" }).click();
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(scene.getByTestId("stairs-outcome")).toContainText("Summit reached: 89 routes");
  await expect(scene.getByTestId("stairs-calls")).toHaveText("177 calls");
  // Repeated work is flagged: climbStairs(8) is computed twice.
  await expect(scene.getByTestId("call-seen").first()).toBeVisible();
  await expect(scene.getByTestId("call-node")).toHaveCount(177);

  // A wrong base case: the climb is marked at the step that went wrong and the summit shows the mismatch.
  await setCode(page, RECURSIVE_BOSS.replace("return 1", "return n"));
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(log.getByTestId("cases-panel")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(scene.getByTestId("stairs-outcome")).toContainText("Returned 55, expected 89");
  await expect(scene.getByTestId("stair-0")).toHaveAttribute("data-wrong", "true");
  await expect(scene.getByTestId("stair-0")).toContainText("should be 1");
});

test("Q opens and closes the Quest Notebook, but types a q in the editor and in notes", async ({ page }) => {
  await signIn(page, "Shortcut Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const dialog = page.getByRole("dialog", { name: path[0].title });
  await expect(page.getByRole("button", { name: "Open quest notebook" })).toHaveAttribute("aria-keyshortcuts", "Q");

  await page.locator("body").press("q");
  await expect(dialog).toBeVisible();
  // Focus is on a tab (not a text field), so Q again closes it.
  await page.keyboard.press("q");
  await expect(dialog).toHaveCount(0);

  // Typing in the editor: q is just a letter.
  const editor = page.getByLabel("Python solution editor");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type("# quick q");
  await expect(editor).toHaveValue(/# quick q/);
  await expect(dialog).toHaveCount(0);

  // Typing in notes: q is just a letter, and the notebook stays open.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Q");
  await expect(dialog).toBeVisible();
  await page.getByRole("tab", { name: "Notes" }).click();
  await page.getByLabel(`Notes for ${path[0].title}`).fill("");
  await page.getByLabel(`Notes for ${path[0].title}`).type("quiet queue");
  await expect(page.getByLabel(`Notes for ${path[0].title}`)).toHaveValue("quiet queue");
  await expect(dialog).toBeVisible();
});

test("the Q shortcut can be switched off, and stays off after a reload", async ({ page }) => {
  await signIn(page, "Quiet Ranger");
  await page.getByRole("button", { name: "Continue Last Quest" }).click();
  const dialog = page.getByRole("dialog", { name: path[0].title });
  await page.locator("body").press("q");
  await expect(dialog).toBeVisible();
  const toggle = page.getByRole("checkbox", { name: /Press Q to open and close this notebook/ });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  // Focus is on the checkbox, not a text field, yet Q no longer closes the notebook.
  await page.keyboard.press("q");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: "Close quest notebook" })).not.toHaveAttribute("aria-keyshortcuts", /.+/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await page.locator("body").press("q");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Open quest notebook" }).click();
  await page.getByRole("checkbox", { name: /Press Q/ }).check();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("body").press("q");
  await expect(dialog).toBeVisible();
});

test("loop replay plays each step as four beats you can pause and step through", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "Beat Ranger");
  await openBoss(page);
  const log = page.getByTestId("combat-log");
  const scene = log.getByTestId("stairs-scene");
  await setCode(page, "class Solution:\n    def climbStairs(self, n: int) -> int:\n        prev, curr = 1, 1\n        for i in range(2, n + 1):\n            prev, curr = curr, prev + curr\n        return curr\n");
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible();
  await page.getByRole("button", { name: "View Animation" }).click();
  await expect(scene).toHaveAttribute("data-mode", "loop");

  // Step to loop step 3 (step 4 = 2 + 3) and walk its beats with the keyboard.
  const label = log.getByTestId("beat-label");
  for (let i = 0; i < 40 && !(await label.innerText()).startsWith("Loop step 3 of 9 · beat 1"); i += 1) await log.getByRole("button", { name: "Step ▶" }).click();
  await expect(scene).toHaveAttribute("data-beat", "add");
  await expect(scene.getByTestId("stairs-merge")).toHaveText("2 + 3 = 5");
  // The pouch uses the player's own names.
  await expect(scene.getByTestId("pouch-slot-a")).toContainText("prev");
  await expect(scene.getByTestId("pouch-slot-b")).toContainText("curr");
  await expect(scene.getByTestId("beat-code")).toContainText("prev, curr = curr, prev + curr");
  await expect(scene.getByTestId("stairs-caption")).toContainText("Beat 1 · Add");

  await scene.locator("..").focus();
  await page.keyboard.press("ArrowRight");
  await expect(scene).toHaveAttribute("data-beat", "slide");
  await expect(scene.getByTestId("stair-2")).toHaveAttribute("data-state", "crack");
  await page.keyboard.press("ArrowRight");
  await expect(scene).toHaveAttribute("data-beat", "forget");
  await expect(scene.getByTestId("stair-2")).toHaveAttribute("data-state", "falling");
  await expect(scene.getByTestId("stair-4")).toHaveAttribute("data-state", "building");
  await expect(scene.getByTestId("pouch-forgotten")).toContainText("2");
  await page.keyboard.press("ArrowRight");
  await expect(scene).toHaveAttribute("data-beat", "store");
  await expect(scene.getByTestId("stair-2")).toHaveAttribute("data-state", "gone");
  await expect(scene.getByTestId("stair-3")).toHaveAttribute("data-state", "held");
  await expect(scene.getByTestId("stair-4")).toHaveAttribute("data-state", "held");
  await expect(scene.getByTestId("change-prev")).toHaveText("prev 2 → 3");
  await expect(scene.getByTestId("change-curr")).toHaveText("curr 3 → 5");
  await page.keyboard.press("ArrowLeft");
  await expect(scene).toHaveAttribute("data-beat", "forget");

  // Space plays and pauses; it doesn't finish in a second (about 40 s at 1×).
  await page.keyboard.press(" ");
  await expect(log.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(scene.getByTestId("stairs-outcome")).toHaveCount(0);
  await page.keyboard.press(" ");
  await expect(log.getByRole("button", { name: "Play" })).toBeVisible();
  await log.getByRole("button", { name: "2×" }).click();
  await expect(log.getByRole("button", { name: "2×" })).toHaveAttribute("aria-pressed", "true");
  await log.getByRole("button", { name: "⏭" }).click();
  await expect(scene.getByTestId("stairs-outcome")).toContainText("Summit reached: 89 routes");
});
