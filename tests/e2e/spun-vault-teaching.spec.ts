import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page, type Locator } from "./fixtures";
import type { VaultLesson, VaultFrame } from "../../lib/spun-vault-teaching";

test.setTimeout(600_000);
const forest = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));
const quests = [...vault.quests, vault.boss] as { id: string; title: string; starterCode: string; solution: { code: string } }[];
const lessons: VaultLesson[] = quests.map(q => JSON.parse(readFileSync(`content/teaching/spun-vault/${q.id}.json`, "utf8")));
const evidence = "docs/evidence/spun-vault/browser";
mkdirSync(evidence, { recursive: true });
const plain = (s: string) => s.replace(/`/g, "");
async function progress(page: Page) { return (await (await page.request.get("/api/progress")).json()).progress; }
async function seed(page: Page, q: typeof quests[number], slug = vault.slug) {
  for (let i = 0; i < 8; i++) {
    const r = await page.request.post("/api/run", { data: { source: q.solution.code, packSlug: slug, challengeId: q.id, mode: "submit" } });
    const body = await r.json();
    if (r.status() === 429) { await page.waitForTimeout(Math.min(60, Number(r.headers()["retry-after"] ?? 5)) * 1000); continue; }
    expect(body.passed, JSON.stringify(body)).toBe(true); return body;
  }
  throw new Error(`Rate limit remained for ${q.id}`);
}
async function signIn(page: Page) {
  await page.goto("/"); await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Vault${Date.now() % 100000000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  for (const q of [...forest.quests, forest.boss]) await seed(page, q, forest.slug);
}
async function open(page: Page, id: string, visitStory = false) {
  const seen = await page.evaluate(id => Boolean(localStorage.getItem(`quest-coder:story-seen:${id}`)), id);
  await page.goto(`/quest/${id}`); await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const story = page.getByTestId("story-strip");
  if (!seen) await expect(story).toBeVisible();
  if (!visitStory && !seen) await story.getByRole("button", { name: "Skip", exact: true }).click();
  if (!visitStory) await expect(page.getByTestId("question-card")).toBeVisible();
}
async function assertFrame(scene: Locator, f: VaultFrame) {
  const actual = await scene.locator("[data-vault-chest]").evaluateAll(elements => elements.map(e => ({ i: Number(e.getAttribute("data-vault-chest")), value: Number(e.getAttribute("data-value")), open: e.getAttribute("data-open") === "true", dim: e.getAttribute("data-dim") === "true" })));
  expect(actual).toEqual(f.nums.map((value, i) => ({ i, value, open: f.opened.includes(i), dim: f.dim.includes(i) })));
  await expect(scene.locator("[data-spent]")).toHaveText(String(f.spent));
  await expect(scene.locator("[data-vault-position]")).toHaveText(f.nums.map((_, i) => String(i)));
  if (f.hi !== undefined && f.hi >= 0 && f.hi < f.nums.length) {
    const marker = await scene.locator('[data-vault-marker="hi"] text').boundingBox();
    const value = await scene.locator(`[data-vault-chest="${f.hi}"] text`).first().boundingBox();
    expect(value!.y - (marker!.y + marker!.height), "hi label must clear chest value").toBeGreaterThanOrEqual(2);
  }
}

test("all four: public scenes, same cards, gated Source, no earned progress and responsive stills", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await signIn(page);
  for (const [index, q] of quests.entries()) {
    const lesson = lessons[index], before = await progress(page);
    await open(page, q.id, true);
    const story = page.getByTestId("story-strip");
    for (const [i, f] of lesson.opening.entries()) {
      await expect(story).toHaveAttribute("data-beat", String(i));
      await expect(story.getByTestId("story-caption")).toHaveText(f.caption);
      await assertFrame(story.getByTestId("spun-vault-scene"), f);
      if (i < lesson.opening.length - 1) await story.getByRole("button", { name: "Next ▶", exact: true }).click();
    }
    await page.screenshot({ path: `${evidence}/${q.id}-${info.project.name}-story.png` });
    // Wide rows scroll only inside the diagram: the story card itself must never scroll sideways or clip its caption.
    const storyBox = (await story.boundingBox())!, captionBox = (await story.getByTestId("story-caption").boundingBox())!;
    expect(captionBox.x).toBeGreaterThanOrEqual(storyBox.x - 1);
    expect(captionBox.x + captionBox.width).toBeLessThanOrEqual(storyBox.x + storyBox.width + 1);
    expect(await story.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await story.getByRole("button", { name: "Done", exact: true }).click();
    const card = page.getByTestId("question-card");
    await expect(card.getByTestId("question-plain")).toContainText(plain(lesson.card.plain));
    await expect(card.getByTestId("question-why")).toContainText(plain(lesson.card.why));
    await page.getByRole("button", { name: "Open quest notebook", exact: true }).click();
    await expect(page.getByTestId("notebook-question-card").getByTestId("question-plain")).toContainText(plain(lesson.card.plain));
    await expect(page.getByTestId("notebook-question-card").getByTestId("question-why")).toContainText(plain(lesson.card.why));
    await page.getByRole("tab", { name: "Solution", exact: true }).click();
    await expect(page.getByText(q.solution.code, { exact: true })).toHaveCount(0);
    await page.getByTestId("quest-notebook").getByRole("button", { name: "Close", exact: true }).click();
    if (info.project.name.includes("phone")) {
      await page.getByRole("button", { name: "Question", exact: true }).click();
      await expect(page.getByTestId("phone-question-card").getByTestId("question-plain")).toContainText(plain(lesson.card.plain));
      await page.getByRole("button", { name: "Question", exact: true }).click();
    }
    await page.getByTestId("open-worked-example").click();
    const worked = page.getByTestId("spun-vault-worked-example");
    for (const [e, example] of lesson.examples.entries()) {
      await worked.getByLabel("Public Run example").selectOption(String(e));
      for (const [i, f] of example.frames.entries()) {
        await assertFrame(worked.getByTestId("spun-vault-scene"), f);
        if (i < example.frames.length - 1) await worked.getByRole("button", { name: "Next", exact: true }).click();
      }
      const returned = worked.getByTestId("spun-vault-return");
      await expect(returned).toContainText(String(example.expected));
      const box = await returned.boundingBox(); expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
      await expect(worked.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
    }
    await worked.getByTestId("spun-vault-return").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${evidence}/${q.id}-${info.project.name}-worked.png` });
    const axe = await new AxeBuilder({ page }).include('[data-testid="spun-vault-worked-example"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    await worked.getByRole("button", { name: "Done", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const after = await progress(page); expect(after.cleared).toEqual(before.cleared); expect(after.rewards).toEqual(before.rewards);
    await seed(page, q);
  }
  expect(errors).toEqual([]);
});

test("independent Story and Worked clocks move actual objects, freeze on Pause and preserve seen drafts", async ({ page }) => {
  await signIn(page); const lesson = lessons[0]; await open(page, lesson.id, true);
  const story = page.getByTestId("story-strip");
  await story.getByRole("button", { name: "⏸ Pause", exact: true }).click();
  const hold = await story.locator("[data-vault-character]").getAttribute("transform");
  await page.waitForTimeout(220); await expect(story.locator("[data-vault-character]")).toHaveAttribute("transform", hold!);
  await story.getByRole("button", { name: "▶ Play", exact: true }).click();
  await expect.poll(() => story.locator("[data-vault-character]").getAttribute("transform")).not.toBe(hold);
  await story.getByRole("button", { name: "⏸ Pause", exact: true }).click();
  await story.getByRole("button", { name: "Skip", exact: true }).focus(); await page.keyboard.press("ArrowRight");
  await expect(story).toHaveAttribute("data-beat", "1"); await page.keyboard.press("ArrowLeft"); await expect(story).toHaveAttribute("data-beat", "0");
  await story.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByTestId("open-worked-example").click(); const worked = page.getByTestId("spun-vault-worked-example");
  const pointerFrame = lesson.examples[0].frames.findIndex(f => f.motion?.type === "pointer" && f.motion.from !== f.motion.to);
  expect(pointerFrame).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < pointerFrame; i++) await worked.getByRole("button", { name: "Next", exact: true }).click();
  await worked.getByRole("button", { name: "Play", exact: true }).click();
  const pointer = worked.locator("[data-vault-pointer]"); const start = await pointer.getAttribute("transform");
  await expect.poll(() => pointer.getAttribute("transform")).not.toBe(start);
  await worked.getByRole("button", { name: "Pause", exact: true }).click();
  const geometry = await worked.locator("svg").innerHTML(); await page.waitForTimeout(250); expect(await worked.locator("svg").innerHTML()).toBe(geometry);
  await worked.getByRole("button", { name: "Next", exact: true }).focus(); await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowRight");
  await worked.getByRole("button", { name: "Done", exact: true }).click();
  const editor = page.getByLabel("Python solution editor"); const draft = "# keep my vault draft\n"; await editor.fill(draft);
  await expect.poll(async () => (await progress(page)).savedCode[lesson.id]).toBe(draft);
  await page.reload(); await expect(editor).toHaveValue(draft); await expect(story).toHaveCount(0);
  await page.getByRole("button", { name: "▶ Story", exact: true }).click(); await story.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(editor).toHaveValue(draft);
  let puts = 0, lastPut = Date.now(); page.on("request", r => { if (r.method() === "PUT" && r.url().endsWith("/api/progress")) { puts++; lastPut = Date.now(); } });
  // Wait for pending entry/draft revision saves to settle; a save loop cannot pass this quiet gate.
  await expect.poll(() => Date.now() - lastPut, { timeout: 10_000 }).toBeGreaterThanOrEqual(2000);
  puts = 0; await page.waitForTimeout(5000); expect(puts).toBe(0);
});

test("editing after a recorded failing Submit retains the shared question above stale failure details", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await signIn(page); await open(page, quests[0].id);
  const editor = page.getByLabel("Python solution editor"), before = await progress(page);
  const wrong = "def find_chest(nums, target):\n    first = nums[0]\n    return -1\n";
  await editor.fill(wrong);
  const response = page.waitForResponse(r => r.url().endsWith("/api/run") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Submit all", exact: true }).click();
  const failed = await (await response).json(); expect(failed.passed).toBe(false); expect(failed.replay.events.length).toBeGreaterThan(0);
  await expect(page.getByTestId("vault-row")).toHaveAttribute("data-mode", "replay");
  await expect(page.getByTestId("cases-panel")).toHaveCount(0);
  await editor.fill(wrong + " ");
  const card = page.getByTestId("question-card"), cases = page.getByTestId("cases-panel");
  await expect(card).toBeVisible(); await expect(cases).toBeVisible(); await expect(cases).toContainText("wrong_answer");
  const a = await card.boundingBox(), b = await cases.boundingBox(); expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y);
  const after = await progress(page); expect(after.cleared).toEqual(before.cleared); expect(after.rewards).toEqual(before.rewards);
});

for (const [index, q] of quests.entries()) test(`${q.id}: real Run/Submit, actual-code replay, clean earned payoff and next starter`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await signIn(page);
  for (const earlier of quests.slice(0, index)) await seed(page, earlier);
  await open(page, q.id); const editor = page.getByLabel("Python solution editor"), before = await progress(page);
  await editor.fill(q.solution.code);
  await page.getByRole("button", { name: "Run basic", exact: true }).click();
  await expect(page.getByText("Basic checks passed.", { exact: false })).toBeVisible({ timeout: 60_000 });
  const afterRun = await progress(page); expect(afterRun.cleared).toEqual(before.cleared); expect(afterRun.rewards).toEqual(before.rewards);
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "View Animation", exact: true }).click();
  await expect(page.getByTestId("vault-row")).toHaveAttribute("data-mode", "replay");
  await editor.fill(q.solution.code + "\n# changed\n"); await expect(page.getByTestId("question-card")).toBeVisible();
  await editor.fill(q.solution.code);
  const submitName = q.id === "boss-mimic-king" ? "Submit Boss" : "Submit all";
  let graded: { passed: boolean; code?: string; replay: { actual: number | string } } | undefined;
  for (let retry = 0; retry < 8; retry++) {
    const response = page.waitForResponse(r => r.url().endsWith("/api/run") && r.request().method() === "POST");
    await page.getByRole("button", { name: submitName, exact: true }).click(); const r = await response; graded = await r.json();
    if (r.status() !== 429) break; await page.waitForTimeout(5000);
  }
  expect(graded?.passed, JSON.stringify(graded)).toBe(true);
  if (q.id === "boss-mimic-king") {
    const finale = page.getByTestId("boss-finale"); await expect(finale).toBeVisible({ timeout: 30_000 }); await expect(finale).toContainText("The Crown Jewel is back in the ledger.");
  } else {
    const clear = page.getByTestId("completion-floating-panel"); await expect(clear).toBeVisible({ timeout: 30_000 });
    await expect(clear).toContainText(q.id === "vault-keepers-ledger" ? "The place, not the number." : q.id === "vault-find-the-seam" ? "There is my starting place." : "One sound decision.");
    await expect(clear).not.toContainText(/mockup|preview only|renderer|authoring/i);
    const b = await clear.boundingBox(); expect(Math.abs(b!.x + b!.width / 2 - page.viewportSize()!.width / 2)).toBeLessThanOrEqual(2);
    await clear.getByRole("button", { name: "Move to next quest", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/quest/${quests[index + 1].id}$`));
    const nextStory = page.getByTestId("story-strip"); await expect(nextStory).toBeVisible(); await nextStory.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(editor).toHaveValue(quests[index + 1].starterCode);
  }
  const after = await progress(page); expect(after.cleared[q.id]).toBe(true);
});
