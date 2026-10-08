import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "./fixtures";
import type { TutorialWorkflow } from "../../lib/tutorial-workflow";
test.setTimeout(600_000);
const lessons: TutorialWorkflow[] = JSON.parse(readFileSync("content/teaching/tutorial-island.json", "utf8"));
const cards: Record<string, { plain: string; steps: string[]; inputs: string[]; output: string; why: string }> = JSON.parse(readFileSync("content/teaching/tutorial-island-cards.json", "utf8"));
const packs = readdirSync("content/server").filter(name => name.startsWith("tutorial-island-")).map(name => JSON.parse(readFileSync(`content/server/${name}`, "utf8"))).sort((a, b) => (a.island.order ?? a.island.after + .5) - (b.island.order ?? b.island.after + .5));
const all = packs.flatMap(pack => [...pack.quests, pack.boss].map(q => ({ ...q, packSlug: pack.slug })));
const evidence = ".data/tutorial-workflow-evidence";
mkdirSync(evidence, { recursive: true });

async function signIn(page: Page) {
  await page.goto("/"); await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Teach${Date.now() % 100000000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
}
async function submit(page: Page, q: typeof all[number]) {
  for (let tries = 0; tries < 3; tries++) {
    const response = await page.request.post("/api/run", { data: { source: q.solution.code, packSlug: q.packSlug, challengeId: q.id, mode: "submit" } });
    if (response.status() === 429) { await page.waitForTimeout(Number(response.headers()["retry-after"] ?? 60) * 1000); continue; }
    const body = await response.json(); expect(body.passed, JSON.stringify(body)).toBe(true); return body;
  }
  throw new Error(`Runner rate limit remained for ${q.id}`);
}
async function open(page: Page, id: string) {
  await page.goto(`/?quest=${id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const story = page.getByTestId("story-strip");
  if (await story.count()) {
    await page.screenshot({ path: `${evidence}/story-${id}-${page.viewportSize()!.width}.png` });
    await story.getByRole("button", { name: "Skip", exact: true }).click();
  }
  await expect(page.getByTestId("open-worked-example")).toBeVisible();
}

test("all28: integrated semantic frames, Notebook, gate, no progress, overflow and errors", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await signIn(page);
  // Real runner submissions unlock the catalog, including the optional cave. No client-side grading/progress spoof.
  for (const q of all) await submit(page, q);
  const before = (await (await page.request.get("/api/progress")).json()).progress;
  const visited: string[] = [];
  for (const lesson of lessons) {
    await open(page, lesson.id); visited.push(lesson.id);
    await expect(page.getByTestId("tutorial-request")).toContainText(cards[lesson.id].plain.replace(/`/g, ""));
    // The question is in the combat log while coding: simple goal + the Notebook's exact Task/Input/Output/Example.
    const q = all.find(item => item.id === lesson.id)!;
    const card = page.getByTestId("question-card");
    await expect(card).toBeVisible();
    // Detailed card (Eric's approved shape): numbered steps, full-sentence Input/Output, Why walking the example.
    const detail = cards[lesson.id];
    const plainText = (text: string) => text.replace(/`/g, "");
    await expect(card.getByTestId("question-plain")).toContainText(plainText(detail.plain));
    const steps = card.getByTestId("question-steps").locator("li");
    await expect(steps).toHaveCount(detail.steps.length);
    for (let s = 0; s < detail.steps.length; s++) await expect(steps.nth(s)).toHaveText(plainText(detail.steps[s]));
    for (const input of detail.inputs) await expect(card.getByTestId("question-inputs")).toContainText(plainText(input));
    await expect(card.getByTestId("question-output")).toHaveText(plainText(detail.output));
    await expect(card.getByTestId("question-why")).toHaveText(`Why: ${plainText(detail.why)}`);
    expect(await steps.first().evaluate(el => getComputedStyle(el).display)).toBe("list-item");
    await expect(card.getByTestId("question-example")).toHaveText(`${q.problem.examples[0].input} → ${q.problem.examples[0].output}`);
    await expect(card.getByTestId("question-signature")).toHaveText(q.signature.replace(/^def\s+/, ""));
    await expect(page.getByTestId("cases-panel")).toHaveCount(0);
    await card.screenshot({ path: `${evidence}/${info.project.name}-${lesson.id}-question-card.png` });
    const editor = page.getByLabel("Python solution editor"); const starter = await editor.inputValue();
    await page.getByTestId("open-worked-example").click();
    const player = page.getByTestId("tutorial-worked-example");
    await expect(player).toHaveAttribute("data-quest", lesson.id);
    await expect(player.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    for (let variant = 0; variant < lesson.examples.length; variant++) {
      await player.getByRole("combobox").selectOption(String(variant));
      const example = lesson.examples[variant];
      for (let i = 0; i < example.frames.length; i++) {
        await expect(player).toHaveAttribute("data-step", String(i));
        await expect(player.getByTestId("teaching-caption")).toContainText(example.frames[i].caption);
        await expect(player.getByTestId("teaching-scene")).toHaveAttribute("data-scene", example.frames[i].visual.kind);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (i < example.frames.length - 1) await player.getByRole("button", { name: "Next →", exact: true }).click();
      }
      await expect(player.getByTestId("teaching-result")).toContainText(example.resultText);
      if (variant === 0 || ["boss-home-yet", "boss-prize-originality", "masq-mirror-spell", "joust-doesnt-count", "boss-grand-tournament"].includes(lesson.id)) {
        await page.screenshot({ path: `${evidence}/${info.project.name}-${lesson.id}-case${variant}.png` });
      }
      await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
      await expect(page.getByTestId("tutorial-onward-story")).toHaveCount(0);
    }
    await player.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByTestId("open-worked-example")).toBeFocused();
    expect(await editor.inputValue()).toBe(starter);
    await page.getByRole("button", { name: "Open quest notebook" }).click();
    // ONE source: the Notebook shows the very same question card text.
    const bookCard = page.getByTestId("notebook-question-card");
    await expect(bookCard.getByTestId("question-steps").locator("li")).toHaveCount(cards[lesson.id].steps.length);
    await expect(bookCard.getByTestId("question-output")).toHaveText(cards[lesson.id].output.replace(/`/g, ""));
    await expect(bookCard.getByTestId("question-why")).toHaveText(`Why: ${cards[lesson.id].why.replace(/`/g, "")}`);
    await expect(bookCard.getByTestId("question-example")).toHaveText(`${q.problem.examples[0].input} → ${q.problem.examples[0].output}`);
    await expect(page.getByTestId("problem-statement")).toContainText(lesson.notebook[0].replace(/\*\*/g, "").replace(/```(?:text|python)?\n?/g, "").replace(/`/g, ""));
    await page.getByRole("tab", { name: "Solution", exact: true }).click();
    await expect(page.getByText("Solution is hidden", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Reference solution")).toHaveCount(0);
    await page.getByTestId("quest-notebook").getByRole("button", { name: "Close", exact: true }).click();
  }
  expect(new Set(visited).size).toBe(28);
  const after = (await (await page.request.get("/api/progress")).json()).progress;
  expect(after.cleared).toEqual(before.cleared); expect(after.rewards).toEqual(before.rewards);
  expect(errors).toEqual([]);
});

test("keyboard, reduced motion, pause, focus return, persistence and idle saves", async ({ page }, info) => {
  await signIn(page); await open(page, "dragon-chests-wanted");
  await page.getByTestId("open-worked-example").click();
  const player = page.getByTestId("tutorial-worked-example");
  if (info.project.name === "tutorial-phone") {
    await expect(player.getByRole("button", { name: "Skip" })).toBeFocused();
    await page.keyboard.press("Shift+Tab"); await expect(player.locator("summary")).toBeFocused();
    await page.keyboard.press("Tab"); await expect(player.getByRole("button", { name: "Skip" })).toBeFocused();
  }
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  const held = await player.getAttribute("data-step"); await page.waitForTimeout(2700);
  await expect(player).toHaveAttribute("data-step", held!);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player).toHaveAttribute("data-step", "1", { timeout: 5000 });
  await expect(player).toHaveAttribute("data-playing", "false");
  await player.getByRole("button", { name: "Replay", exact: true }).click();
  await page.keyboard.press("ArrowRight"); await expect(player).toHaveAttribute("data-step", "1");
  await page.keyboard.press("ArrowLeft"); await expect(player).toHaveAttribute("data-step", "0");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(player.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  await page.keyboard.press("Escape"); await expect(player).toHaveCount(0);
  await expect(page.getByTestId("open-worked-example")).toBeFocused();
  await page.getByLabel("Python solution editor").fill("# retained only by Continue\ndef chests_wanted():\n    return 1\n");
  await expect.poll(async () => (await (await page.request.get("/api/progress")).json()).progress.savedCode["dragon-chests-wanted"]).toContain("retained only");
  await page.waitForTimeout(1500); let saves = 0;
  page.on("request", request => { if (request.method() === "PUT" && request.url().includes("/api/progress")) saves++; });
  await page.waitForTimeout(5500); expect(saves).toBe(0);
  await page.reload(); await page.getByRole("button", { name: "Continue Last Quest" }).click();
  await expect(page.getByLabel("Python solution editor")).toHaveValue(/retained only/);
  await expect(page.getByTestId("open-worked-example")).toContainText("Replay worked example");
});

test("all28: only real passing Submit clears and shows each approved payoff", async ({ page }, info) => {
  await signIn(page); await page.emulateMedia({ reducedMotion: "reduce" });
  const paid: string[] = [];
  for (const q of all) {
    await open(page, q.id);
    const editor = page.getByLabel("Python solution editor");
    if (q.id === "dragon-chests-wanted") {
      await editor.fill("def chests_wanted():\n    return 999\n");
      await page.getByRole("button", { name: "Submit all", exact: true }).click();
      await expect(page.getByTestId("submit-moment")).toContainText(/failed/i, { timeout: 60000 });
      await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
      await editor.fill(q.solution.code);
      await page.getByRole("button", { name: "Run basic", exact: true }).click();
      await expect(page.getByTestId("cases-panel")).toBeVisible({ timeout: 60000 });
      // Results replace the question right after a run; editing brings the question back above them.
      await expect(page.getByTestId("question-card")).toHaveCount(0);
      await editor.press("End"); await editor.type(" ");
      await expect(page.getByTestId("question-card")).toBeVisible();
      await expect(page.getByTestId("cases-panel")).toBeVisible();
      await page.screenshot({ path: `${evidence}/${info.project.name}-question-card-after-edit.png` });
      await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
      const progress = (await (await page.request.get("/api/progress")).json()).progress;
      expect(progress.cleared[q.id]).toBeUndefined();
    }
    await editor.fill(q.solution.code);
    let body;
    for (let attempt = 0; attempt < 4; attempt++) {
      const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/run") && response.request().method() === "POST");
      await page.getByRole("button", { name: q.id.startsWith("boss-") ? "Submit Boss" : "Submit all", exact: true }).click();
      const response = await responsePromise; body = await response.json();
      if (body.code !== "rate_limited") break;
      await page.waitForTimeout(5000);
    }
    expect(body.passed, JSON.stringify(body)).toBe(true);
    const lesson = lessons.find(item => item.id === q.id)!;
    const payoff = q.id.startsWith("boss-") ? page.getByTestId("tutorial-boss-payoff") : page.getByTestId("completion-floating-panel");
    await expect(payoff).toContainText(lesson.success, { timeout: 60000 });
    expect(body.progress.cleared[q.id]).toBeTruthy(); paid.push(q.id);
    await page.screenshot({ path: `${evidence}/${info.project.name}-${q.id}-submit.png` });
    if (q.id === "boss-big-pick") {
      // The optional Goblin must never gate the main path.
      const next = all.find(item => item.id === "wobble-read-dance-card")!;
      const wrong = await page.request.post("/api/run", { data: { source: "def count_steps(card):\n    return -99\n", packSlug: next.packSlug, challengeId: next.id, mode: "submit" } });
      expect(wrong.status()).not.toBe(403);
    }
  }
  expect(new Set(paid).size).toBe(28);
});
