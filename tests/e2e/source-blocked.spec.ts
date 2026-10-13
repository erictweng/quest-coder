import { readFileSync } from "node:fs";
import { expect, type Page, postRun, test } from "./fixtures";

/**
 * A quest's source rule (`grading.forbid: ["division"]`): code that divides is blocked before anything runs, on Run
 * basic and on Submit, with the spot marked in the editor. A block is not an attempt: no history row, no clear, no
 * reward, no streak day. No released quest has the rule yet, so this spec needs a runner whose private pack adds it to
 * Pip's nests (`QUEST_CODER_E2E_SOURCE_RULE=patience-pip-nests`):
 *
 *   python3 scripts/make_source_rule_fixture.py .data/<dir>/source-rule-pack.json patience-pip-nests
 *   QUEST_CODER_PRIVATE_PACK_PATH=$PWD/.data/<dir>/source-rule-pack.json python3 runner/service/app.py
 *
 * The first test forces Run basic through the server fallback (no Worker); the second injects the rule into the
 * challenge the page hands its Pyodide worker, so the browser engine itself blocks (also covered in Pyodide by
 * tests/unit/browser-grading-parity.test.ts).
 */
const QUEST = "patience-pip-nests";
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const quest = pack.quests.find((item: { id: string }) => item.id === QUEST);
const reference: string = quest.solution.code;
const lines = reference.split("\n");
const defLine = lines.findIndex((line) => line.includes("def fib"));
// Line 3 (1-based) divides; the slash in the comment and the string are fine.
const DIVIDING = [...lines.slice(0, defLine + 1), "        half = n // 2  # a / b is fine in a comment", ...lines.slice(defLine + 1)].join("\n");
const ASTRAL = [...lines.slice(0, defLine + 1), "        s = '😀'; h = n // 2", ...lines.slice(defLine + 1)].join("\n");
const SLASH_TEXT =[...lines.slice(0, defLine + 1), "        note = 'a/b'  # a / b", ...lines.slice(defLine + 1)].join("\n");

test.skip(process.env.QUEST_CODER_E2E_SOURCE_RULE !== QUEST, "needs a runner pack with the no-division rule on Pip's nests");

async function openQuest(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
  await page.goto(`/?quest=${QUEST}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip" });
  if (await skip.isVisible({ timeout: 2_000 }).catch(() => false)) await skip.click();
}

/** The combat log's "Log (n)" button counts this quest's attempt history. */
async function expectAttempts(page: Page, count: number) {
  await expect(page.getByRole("button", { name: `Log (${count})`, exact: true })).toBeVisible();
}

test("division is blocked on Run and Submit, marks the spot and costs no attempt", async ({ page }) => {
  test.setTimeout(150_000);
  // No Python in this browser: Run basic falls back to the runner, which applies the pack's rule.
  await page.addInitScript(() => { Object.defineProperty(window, "Worker", { value: undefined }); });
  await openQuest(page, `Block${Date.now() % 1_000_000}`);

  // The API: both modes answer with the block; nothing cleared, rewarded or dated.
  for (const mode of ["run", "submit"] as const) {
    const response = await postRun(page.request, { data: { source: DIVIDING, packSlug: pack.slug, challengeId: QUEST, mode, localDate: "2026-10-08" } });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ kind: "source_blocked", status: "source_blocked", passed: false, executed: false, attemptDelta: 0, mode, cases: [], replay: null });
    expect(body.block).toEqual({ code: "division_forbidden", message: "No dividing on this quest: `//` on line 3. Nothing ran and no attempt was used.", line: 3, col: 18, endLine: 3, endCol: 20 });
    expect(body.reward).toBeUndefined();
    expect(body.progress.cleared[QUEST]).toBeFalsy();
    expect(body.progress.activeDays).toEqual({});
  }
  const progress = await (await page.request.get("/api/progress")).json();
  expect(progress.progress.cleared[QUEST]).toBeFalsy();
  expect(progress.progress.rewards.xp).toBe(0);
  expect(progress.progress.activeDays).toEqual({});

  const editor = page.getByLabel("Python solution editor");
  await expectAttempts(page, 0);

  // Submit all: blocked, the editor marks line 3, the history doesn't grow.
  await editor.fill(DIVIDING);
  await page.getByRole("button", { name: "Submit all" }).click();
  const notice = page.getByTestId("source-blocked");
  await expect(notice).toContainText("No dividing on this quest: `//` on line 3. Nothing ran and no attempt was used. (line 3, column 18)");
  await expect(page.getByTestId("editor-error-line")).toHaveAttribute("data-line", "3");
  await expect(page.getByTestId("editor-error-squiggle").locator(".mq-squiggle")).toHaveText("//");
  await expectAttempts(page, 0);

  // Emoji before the operator: the block's columns are editor (UTF-16) columns, so the squiggle still sits on `//`.
  await editor.fill(ASTRAL);
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect(notice).toContainText("(line 3, column 25)");
  await expect(page.getByTestId("editor-error-squiggle")).toHaveAttribute("data-start", "24");
  await expect(page.getByTestId("editor-error-squiggle").locator(".mq-squiggle")).toHaveText("//");
  await expectAttempts(page, 0);

  // Run basic: the same block, still no attempt.
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(notice).toBeVisible({ timeout: 60_000 });
  await expectAttempts(page, 0);

  // Slashes in a comment or a string are not division: Run basic runs and is an attempt.
  await editor.fill(SLASH_TEXT);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 60_000 });
  await expect(notice).toHaveCount(0);
  await expectAttempts(page, 1);

  // The reference clears with Submit all: one more attempt, and the clear is server-owned.
  await editor.fill(reference);
  await page.getByRole("button", { name: "Submit all" }).click();
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.cleared[QUEST], { timeout: 60_000 }).toBeTruthy();
  await expectAttempts(page, 2);
  await page.getByRole("button", { name: "Log (2)", exact: true }).click();
  await expect(page.getByTestId("attempt-row")).toHaveCount(2);
  await expect(page.getByTestId("attempt-row").first()).toContainText("Submit all · passed");
  await expect(page.getByTestId("attempt-row").last()).toContainText("Run basic · passed");
  // Only that real Submit dated a training day.
  expect(Object.values((await (await page.request.get("/api/progress")).json()).progress.activeDays)).toEqual([1]);
});

test("Run basic in the browser (Pyodide) blocks too, without calling the server or recording an attempt", async ({ page }) => {
  test.setTimeout(150_000);
  // Test fixture at the page/worker boundary: the public pack has no rule yet, so add the no-division rule to the
  // challenge this page hands its Run worker (no production pack changes).
  await page.addInitScript((questId) => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]) {
      const run = message as { type?: string; challenge?: { id?: string } };
      if (run?.type === "run" && run.challenge?.id === questId) message = { ...run, challenge: { ...run.challenge, grading: { forbid: ["division"] } } };
      return (post as (this: Worker, ...args: unknown[]) => void).call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
  }, QUEST);
  const serverRuns: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/run")) serverRuns.push(request.method()); });
  await openQuest(page, `BrowserBlock${Date.now() % 1_000_000}`);
  const editor = page.getByLabel("Python solution editor");

  await editor.fill(ASTRAL);
  await page.getByRole("button", { name: "Run basic" }).click();
  const notice = page.getByTestId("source-blocked");
  await expect(notice).toContainText("No dividing on this quest: `//` on line 3. Nothing ran and no attempt was used. (line 3, column 25)", { timeout: 90_000 });
  await expect(page.getByTestId("editor-error-squiggle").locator(".mq-squiggle")).toHaveText("//");
  await expectAttempts(page, 0);
  expect(serverRuns, "graded in the browser, not by the runner").toEqual([]);

  // The same browser engine then runs allowed code normally, and that is an attempt.
  await editor.fill(SLASH_TEXT);
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 60_000 });
  await expectAttempts(page, 1);
  expect(serverRuns).toEqual([]);
});
