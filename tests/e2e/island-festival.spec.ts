import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "./fixtures";
import type { TutorialWorkflow } from "../../lib/tutorial-workflow";
import { festivalPayoff } from "../../lib/island-festival-payoff";
test.setTimeout(600_000);
const lessons: TutorialWorkflow[] = JSON.parse(readFileSync("content/teaching/tutorial-island.json", "utf8"));
const cards: Record<string, { plain: string; steps: string[]; inputs: string[]; output: string; why: string }> = JSON.parse(readFileSync("content/teaching/tutorial-island-cards.json", "utf8"));
const packs = readdirSync("content/server").filter(name => name.startsWith("tutorial-island-")).map(name => JSON.parse(readFileSync(`content/server/${name}`, "utf8"))).sort((a, b) => (a.island.order ?? a.island.after + .5) - (b.island.order ?? b.island.after + .5));
const all = packs.flatMap(pack => [...pack.quests, pack.boss].map(q => ({ ...q, packSlug: pack.slug })));
const festival = JSON.parse(readFileSync("content/teaching/island-festival/dragon.json", "utf8")).concat(...["wobblesworth", "masquerade", "joust-goblin"].map(name => JSON.parse(readFileSync(`content/teaching/island-festival/${name}.json`, "utf8"))));
const evidence = "docs/evidence/island-festival/integration/browser";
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
  const firstStory = await page.evaluate(id => !localStorage.getItem(`quest-coder:story-seen:${id}`), id);
  const firstArrival = id === "dragon-chests-wanted" && await page.evaluate(() => !localStorage.getItem("quest-coder:festival-arrival"));
  await page.goto(`/?quest=${id}`);
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  const story = page.getByTestId("story-strip");
  // The editor can mount before the first-open effect. Await the expected story, never race a count().
  if (firstStory && firstArrival) {
    await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
    await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-stage", "dock");
    await page.screenshot({ path: `${evidence}/arrival-${page.viewportSize()!.width}.png` });
    await story.getByRole("button", { name: "Skip", exact: true }).click();
  }
  if (firstStory) await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-stage", festival.find((q: {id:string}) => q.id === id).openingScenes[0].stage);
  if (await story.count()) {
    const entry = festival.find((q: { id: string }) => q.id === id)!;
    for (let i = 0; i < entry.openingScenes.length; i++) {
      await expect(story).toHaveAttribute("data-beat", String(i));
      await expect(story.getByTestId("story-caption")).toHaveText(entry.openingScenes[i].caption);
      await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-scene", String(i));
      if (id === "masq-how-many-dukes" && i === 2) {
        await expect(story.locator('[data-object="requested-mask"]')).toContainText("z");
        await expect(story.getByTestId("festival-action-state")).toHaveAttribute("data-count","0");
      }
      if (id === "masq-how-many-dukes" && i === 3 && await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        await expect(story.locator('[data-kind="mask"][data-mark="cross"]')).toHaveCount(5);
        await expect(story.getByTestId("festival-action-state")).toHaveAttribute("data-end","true");
        await page.screenshot({path:`${evidence}/dukes-semantic-${page.viewportSize()!.width}.png`});
      }
      if (id === "masq-tally-book" && i === 2 && await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        await expect(story.locator('[data-object="tally-book"]')).toContainText("a : 1");
        await page.screenshot({path:`${evidence}/tally-semantic-${page.viewportSize()!.width}.png`});
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (i < entry.openingScenes.length - 1) await story.getByRole("button", { name: "Next ▶", exact: true }).click();
    }
    await page.screenshot({ path: `${evidence}/story-${id}-${page.viewportSize()!.width}.png` });
    await story.getByRole("button", { name: "Done", exact: true }).click();
  }
  await expect(page.getByTestId("open-worked-example")).toBeVisible();
}

test("Dukes completed SVG marks and counter remain separated on the real solve screen",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});await signIn(page);
  for(const q of all){if(q.id==="masq-how-many-dukes")break;await submit(page,q);}
  await page.goto("/?quest=masq-how-many-dukes");
  const story=page.getByTestId("story-strip");await expect(story).toBeVisible();
  for(let i=0;i<3;i++)await story.getByRole("button",{name:"Next ▶",exact:true}).click();
  await expect(story.locator('[data-kind="mask"][data-mark="cross"]')).toHaveCount(5);
  await expect(story.locator('[data-object="counter"]')).toContainText("0");
  const end=await story.locator('[data-object="end"]').boundingBox();
  const counter=await story.locator('[data-object="counter"]').boundingBox();
  expect(end!.x).toBeGreaterThan(counter!.x+counter!.width);
  await page.screenshot({path:`${evidence}/dukes-semantic-${page.viewportSize()!.width}.png`});
});

test("returning browser receives new arrival without replaying a seen quest intro or resetting earned state", async ({page})=>{
  await signIn(page);
  const q=all.find(q=>q.id==="dragon-chests-wanted")!;
  await submit(page,q);
  const before=(await(await page.request.get("/api/progress")).json()).progress;
  await page.evaluate(()=>localStorage.setItem("quest-coder:story-seen:dragon-chests-wanted","seen"));
  await page.goto("/?quest=dragon-chests-wanted");
  const player=page.getByTestId("story-strip");
  await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
  await player.getByRole("button",{name:"Skip",exact:true}).click();
  await expect(player).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(page.getByTestId("festival-arrival")).toHaveCount(0);
  await page.getByRole("button",{name:"Replay island arrival",exact:true}).click();
  await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
  await player.getByRole("button",{name:"Skip",exact:true}).click();
  const after=(await(await page.request.get("/api/progress")).json()).progress;
  expect(after.cleared).toEqual(before.cleared);expect(after.rewards).toEqual(before.rewards);
});

test("festival arrival and story share a pausable clock, keyboard navigation, stills and no progress", async ({ page }, info) => {
  await signIn(page);
  await page.goto("/?quest=dragon-chests-wanted");
  const player = page.getByTestId("story-strip");
  await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
  await expect(player.getByTestId("festival-picture")).toHaveAttribute("data-phase", "arrive");
  await player.getByRole("button", { name: "⏸ Pause", exact: true }).click();
  const u = await player.getByTestId("festival-picture").getAttribute("data-u");
  await page.waitForTimeout(400);
  await expect(player.getByTestId("festival-picture")).toHaveAttribute("data-u", u!);
  await player.getByRole("button", { name: "▶ Play", exact: true }).click();
  await expect.poll(async () => player.getByTestId("festival-picture").getAttribute("data-u")).not.toBe(u);
  await player.getByRole("button", { name: "⏸ Pause", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await expect(player.getByTestId("festival-picture")).toHaveAttribute("data-phase", "programme-flight");
  await page.keyboard.press("ArrowLeft");
  await expect(player).toHaveAttribute("data-beat", "0");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const axe = await new AxeBuilder({page}).include("[data-testid=story-strip]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  await player.screenshot({path:`${evidence}/${info.project.name}-arrival-still.png`});
  await player.getByRole("button", {name:"Skip",exact:true}).focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("festival-arrival")).toHaveCount(0);
  await expect(player.getByTestId("festival-picture")).toHaveAttribute("data-stage", "dragon");
  await player.getByRole("button", {name:"Skip",exact:true}).click();
  const editor = page.getByLabel("Python solution editor");
  await editor.fill("# my draft stays mine\n");
  await page.getByRole("button", {name:"Replay island arrival",exact:true}).click();
  await player.getByRole("button", {name:"Skip",exact:true}).click();
  await expect(editor).toHaveValue("# my draft stays mine\n");
  const progress = (await (await page.request.get("/api/progress")).json()).progress;
  expect(progress.cleared["dragon-chests-wanted"]).toBeUndefined();
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(page.getByTestId("festival-arrival")).toHaveCount(0);
  await expect(player).toHaveCount(0);
});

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
    // Phones: the compact Question strip sits above the editor with this quest's plain line; desktop has none.
    const strip = page.getByTestId("phone-question-strip");
    if (info.project.name === "festival-phone") {
      await expect(strip.getByTestId("phone-question-plain")).toContainText(plainText(detail.plain));
      const [stripBox, editorBox] = [await strip.boundingBox(), await page.getByLabel("Python solution editor").boundingBox()];
      expect(stripBox!.y + stripBox!.height).toBeLessThanOrEqual(editorBox!.y);
    } else await expect(strip).toHaveCount(0);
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

test("phone Question strip: above the editor, same card as the combat log, remembered per session", async ({ page }, info) => {
  const shots = `${evidence}/phone-question-strip`; mkdirSync(shots, { recursive: true });
  const id = "dragon-chests-wanted";
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page); await open(page, id);
  const strip = page.getByTestId("phone-question-strip");
  const logCard = page.getByTestId("question-card");
  const editor = page.getByLabel("Python solution editor");
  if (info.project.name !== "festival-phone") {
    // Desktop layout unchanged: no strip, the combat-log card beside the editor.
    await expect(strip).toHaveCount(0);
    await expect(logCard).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${shots}/desktop.png` });
    return;
  }
  const toggle = strip.getByRole("button", { name: "Question", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const controls = await toggle.getAttribute("aria-controls");
  expect(controls).toBeTruthy();
  expect(await page.evaluate(target => Boolean(document.getElementById(target!)), controls)).toBe(true);
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Collapsed: only the card's In plain words line, above the editor.
  await expect(strip.getByTestId("phone-question-plain")).toHaveText(`In plain words: ${cards[id].plain.replace(/`/g, "")}`);
  await expect(strip.getByTestId("phone-question-card")).toHaveCount(0);
  const stripBox = (await strip.boundingBox())!; const editorBox = (await editor.boundingBox())!;
  expect(stripBox.y + stripBox.height).toBeLessThanOrEqual(editorBox.y);
  expect(editorBox.y).toBeLessThan(844);
  // The combat-log card is kept further down the page.
  await expect(logCard).toHaveCount(1);
  expect((await logCard.boundingBox())!.y).toBeGreaterThan(editorBox.y);
  // The fixed Quest Notebook button never covers the strip.
  const book = (await page.getByRole("button", { name: "Open quest notebook" }).boundingBox())!;
  const overlap = !(book.x >= stripBox.x + stripBox.width || book.x + book.width <= stripBox.x || book.y >= stripBox.y + stripBox.height || book.y + book.height <= stripBox.y);
  expect(overlap).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/phone-collapsed.png` });
  // Keyboard: Enter expands to the very same QuestionCard as the combat log.
  await toggle.focus(); await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const full = strip.getByTestId("phone-question-card");
  await expect(full).toBeVisible();
  for (const part of ["question-flavour", "question-plain", "question-signature", "question-steps", "question-inputs", "question-output", "question-example", "question-why"]) {
    await expect(full.getByTestId(part)).toHaveText((await logCard.getByTestId(part).textContent())!);
  }
  await expect(full.getByTestId("question-steps").locator("li")).toHaveCount(cards[id].steps.length);
  const axe = await new AxeBuilder({ page }).include("[data-testid=phone-question-strip]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/phone-expanded.png` });
  // Open state survives a reload (sessionStorage) and opening the quest again.
  await page.reload(); await open(page, id);
  await expect(page.getByTestId("phone-question-strip").getByRole("button", { name: "Question", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("phone-question-card")).toBeVisible();
  // Space collapses; collapsed state survives a reload too.
  await page.getByTestId("phone-question-strip").getByRole("button", { name: "Question", exact: true }).focus(); await page.keyboard.press("Space");
  await expect(page.getByTestId("phone-question-card")).toHaveCount(0);
  await page.reload(); await open(page, id);
  const again = page.getByTestId("phone-question-strip").getByRole("button", { name: "Question", exact: true });
  await expect(again).toHaveAttribute("aria-expanded", "false");
  // Typing never moves the editor: the strip doesn't change while the player codes.
  const pageTop = () => editor.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
  const top = await pageTop();
  await page.evaluate(() => window.scrollTo(0, 0));
  await editor.click({ position: { x: 200, y: 84 } }); await editor.type("    # trying an idea");
  expect(await pageTop()).toBe(top);
  // (A pre-existing phone quirk scrolls the page shortly after typing, with or without the strip; wait it out for the shot.)
  await page.waitForTimeout(1000); await page.evaluate(() => window.scrollTo(0, 0));
  expect(await pageTop()).toBe(top);
  await expect(page.getByTestId("phone-question-plain")).toBeInViewport();
  await expect(editor).toBeFocused();
  await page.screenshot({ path: `${shots}/phone-typing.png` });
});

test("keyboard, reduced motion, pause, focus return, persistence and idle saves", async ({ page }, info) => {
  await signIn(page); await open(page, "dragon-chests-wanted");
  await page.getByTestId("open-worked-example").click();
  const player = page.getByTestId("tutorial-worked-example");
  if (info.project.name === "festival-phone") {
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
  await page.reload(); // /quest/<id> resumes in place.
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
      await page.getByTestId("question-card").screenshot({ path: `${evidence}/${info.project.name}-question-card-after-edit.png` });
      await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
      const progress = (await (await page.request.get("/api/progress")).json()).progress;
      expect(progress.cleared[q.id]).toBeUndefined();
    }
    await editor.fill(q.solution.code);
    if (q.id === "boss-grand-tournament") {
      await page.getByRole("button", { name: "Run basic", exact: true }).click();
      await expect(page.getByTestId("cases-panel")).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("festival-departure")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Replay departure", exact: true })).toHaveCount(0);
    }
    let body;
    for (let attempt = 0; attempt < 4; attempt++) {
      const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/run") && response.request().method() === "POST");
      await page.getByRole("button", { name: q.id.startsWith("boss-") ? "Submit Boss" : "Submit all", exact: true }).click();
      const response = await responsePromise; body = await response.json();
      if (body.code !== "rate_limited") break;
      await page.waitForTimeout(5000);
    }
    expect(body.passed, JSON.stringify(body)).toBe(true);
    const payoff = q.id.startsWith("boss-") ? page.getByTestId("tutorial-boss-payoff") : page.getByTestId("completion-floating-panel");
    const message = festivalPayoff(lessons.find(item => item.id === q.id), body)!;
    await expect(payoff).toContainText(message, { timeout: 60000 });
    await expect(payoff).not.toContainText(/offline|preview only|authoritative|provisional|keep the actual|after a passing Submit/i);
    expect(body.progress.cleared[q.id]).toBeTruthy(); paid.push(q.id);
    // Never put reference source into screenshots. Capture only the payoff element.
    await payoff.screenshot({ path: `${evidence}/${info.project.name}-${q.id}-payoff.png` });
    if (q.id === "boss-grand-tournament") {
      await expect(page.getByTestId("festival-departure")).toHaveCount(0);
      const finale = page.getByTestId("boss-finale");
      await finale.getByRole("button").last().click();
      await finale.getByRole("button").last().click();
      await finale.getByRole("button").last().click();
      await expect(page.getByTestId("festival-departure")).toHaveCount(1);
      const story = page.getByTestId("story-strip");
      await story.getByRole("button", { name: "Next ▶", exact: true }).click();
      await expect(story.getByTestId("story-caption")).toHaveText("You are ready now. It’s time to set you off.");
      await story.getByRole("button", { name: "Next ▶", exact: true }).click();
      await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-phase", "board");
      await story.getByRole("button", { name: "Next ▶", exact: true }).click();
      await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-phase", "sailaway");
      await story.getByRole("button", { name: "Next ▶", exact: true }).click();
      await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-phase", "harbour");
      await story.screenshot({ path: `${evidence}/${info.project.name}-departure.png` });
      await story.getByRole("button", { name: "Done", exact: true }).click();
      await expect(page.getByTestId("festival-departure")).toHaveCount(0);
      // An earned account can submit again without duplicating rewards, then replay/skip the farewell.
      await open(page, q.id);
      await editor.fill(q.solution.code);
      const again = page.waitForResponse(r => r.url().endsWith("/api/run") && r.request().method() === "POST");
      await page.getByRole("button", {name:"Submit Boss",exact:true}).click();
      expect((await (await again).json()).passed).toBe(true);
      await expect(page.getByRole("button", {name:"Replay departure",exact:true})).toBeVisible({timeout:60000});
      await page.getByRole("button", {name:"Replay departure",exact:true}).click();
      await expect(page.getByTestId("festival-departure")).toHaveCount(1);
      await story.getByRole("button", {name:"Skip",exact:true}).click();
      await expect(page.getByTestId("festival-departure")).toHaveCount(0);
      expect((await (await page.request.get("/api/progress")).json()).progress.rewards).toEqual(body.progress.rewards);
    }
    if (q.id === "boss-big-pick") {
      // The optional Goblin must never gate the main path.
      const next = all.find(item => item.id === "wobble-read-dance-card")!;
      const wrong = await page.request.post("/api/run", { data: { source: "def count_steps(card):\n    return -99\n", packSlug: next.packSlug, challengeId: next.id, mode: "submit" } });
      expect(wrong.status()).not.toBe(403);
    }
  }
  expect(new Set(paid).size).toBe(28);
});
