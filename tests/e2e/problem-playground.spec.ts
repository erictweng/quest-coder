import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "./fixtures";

/**
 * Problem playgrounds on the solve screen (Eric's decision 5a, PR 2 of the interactive-problem revamp).
 *
 * For every `presentation: "interactive"` problem with a playground:
 * - the combat log shows a COMPACT playground directly under LeetCode's statement; it follows the statement's rule
 *   (before the first Run; replaced by the results after Run/Submit; back above the stale results once the code
 *   changes) and keeps its state the whole time;
 * - the Quest Notebook's Question tab is an OPEN BOOK: statement on the left page, full playground on the right page;
 *   a narrow journal stacks them; the phone Notebook has Problem / Playground buttons (one page at a time);
 * - the Worked example is gone for these problems (the playground replaces it);
 * - everything stays inside its module at every window size, combat-log width and the smallest Notebook.
 */
const read = (file: string) => JSON.parse(readFileSync(`content/server/${file}.json`, "utf8"));
const forest = read("forest-of-patience-climbing-stairs");
const penny = read("hashbury-pennywhistle");
const graphs = read("problems-graphs");

type Case = { id: string; solution: string; predict: (pg: Locator) => Promise<void>; answer: RegExp };
const CASES: Case[] = [
  {
    id: penny.boss.id, solution: penny.boss.solution.code, answer: /\[0,1\]/,
    predict: async (pg) => {
      await pg.getByRole("button", { name: "Pick index 0", exact: true }).click();
      await pg.getByRole("button", { name: "Pick index 1", exact: true }).click();
    }
  },
  {
    id: forest.boss.id, solution: forest.boss.solution.code, answer: /Output:\s*3/,
    predict: async (pg) => { await pg.getByLabel("My guess: how many distinct ways").fill("3"); }
  },
  {
    id: graphs.quests[0].id, solution: graphs.quests[0].solution.code, answer: /Output:\s*1/,
    predict: async (pg) => { await pg.getByLabel("My guess: how many islands").fill("1"); }
  }
];

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

/** Run basic runs the public cases in the browser (Pyodide); wait for the case log. */
async function runBasic(page: Page) {
  await page.getByRole("button", { name: "Run basic" }).click();
  await expect(page.getByTestId("combat-log").getByTestId("cases-panel")).toBeVisible({ timeout: 90_000 });
}

async function openNotebook(page: Page) {
  const toggle = page.getByRole("button", { name: "Open quest notebook" });
  // Pixel 7 emulation can leave the editor over the fixed toggle's hit point; the toggle itself is on screen.
  if (isPhone(page)) await toggle.dispatchEvent("click"); else await toggle.click();
  const notebook = page.getByTestId("quest-notebook");
  await expect(notebook).toBeVisible();
  return notebook;
}

/** The element and every descendant stay inside `container`; long pre lines wrap; the page never scrolls sideways. */
const fitsCheck = ({ selector, container }: { selector: string; container: string }) => {
  const el = document.querySelector(selector) as HTMLElement | null;
  const box = el?.closest(container) as HTMLElement | null;
  if (!el || !box) return { found: false };
  const card = el.getBoundingClientRect(), outer = box.getBoundingClientRect();
  const out = [...el.querySelectorAll("*")].filter((child) => {
    if (child.closest("pre") && child.tagName !== "PRE") return false;
    const r = child.getBoundingClientRect();
    return !(r.width === 0 || (r.left >= card.left - 1 && r.right <= card.right + 1));
  }).map((child) => `${child.tagName.toLowerCase()}.${(child.getAttribute("class") ?? "").split(" ")[0]}`);
  const pres = [...el.querySelectorAll("pre")].every((pre) => pre.scrollWidth <= pre.clientWidth + 1);
  return { found: true, inside: card.left >= outer.left - 1 && card.right <= outer.right + 1, out: out.slice(0, 5), pres, pageFits: document.documentElement.scrollWidth <= innerWidth };
};
const FITS = { found: true, inside: true, out: [], pres: true, pageFits: true };

const axeClean = async (page: Page, selector: string) => {
  const results = await new AxeBuilder({ page }).include(selector).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations, `${selector}: ${JSON.stringify(results.violations, null, 2)}`).toEqual([]);
};

for (const c of CASES) {
  test(`${c.id}: compact playground under the statement in the combat log; Run hides it, editing brings it back with its state`, async ({ page }) => {
    test.skip(isPhone(page), "phones: covered by the phone Notebook test");
    test.setTimeout(150_000);
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
    await signIn(page, `Pg${Date.now() % 100000}`);
    await page.goto(`/quest/${c.id}`);
    const log = page.getByTestId("combat-log");
    const statement = log.getByTestId("lc-statement");
    const wrap = log.getByTestId("log-playground");
    const pg = wrap.getByTestId("playground");
    await expect(statement).toBeVisible();
    await expect(pg).toBeVisible();
    await expect(pg).toHaveClass(/is-compact/);
    // Directly under the statement: nothing between them, and below it on screen.
    expect(await statement.evaluate((el) => el.nextElementSibling?.getAttribute("data-testid"))).toBe("log-playground");
    const s = (await statement.boundingBox())!, p = (await pg.boundingBox())!;
    expect(p.y).toBeGreaterThanOrEqual(s.y + s.height - 1);
    // The playground replaces the Worked example on interactive problems.
    await expect(page.getByTestId("open-worked-example")).toHaveCount(0);
    await expect(page.getByTestId("worked-example")).toHaveCount(0);

    // Predict, then lift the flap: the answer and the verdict show.
    await expect(pg.getByTestId("pg-answer")).toHaveAttribute("aria-hidden", "true");
    await c.predict(pg);
    await pg.getByRole("button", { name: "Check my answer" }).click();
    await expect(pg.getByTestId("pg-answer")).toHaveAttribute("aria-hidden", "false");
    await expect(pg.getByTestId("pg-answer")).toContainText(c.answer);
    await expect(pg.getByTestId("pg-answer")).toContainText("You got it.");
    await axeClean(page, "[data-testid=log-playground]");

    // Run basic with the solution: the results replace the statement and the playground.
    const editor = page.getByLabel("Python solution editor");
    await editor.fill(c.solution);
    await runBasic(page);
    await expect(log.getByTestId("cases-panel")).toBeVisible({ timeout: 90_000 });
    await expect(statement).toHaveCount(0);
    await expect(pg).toBeHidden();
    // Editing brings both back above the stale results, and the playground kept its revealed answer.
    await editor.press("End");
    await editor.pressSequentially(" ");
    await expect(log.getByTestId("lc-statement")).toBeVisible();
    await expect(pg).toBeVisible();
    await expect(pg.getByTestId("pg-answer")).toContainText("You got it.");
    const order = await log.evaluate((el) => {
      const pgTop = el.querySelector("[data-testid=log-playground]")!.getBoundingClientRect().top;
      const cases = el.querySelector("[data-testid=cases-panel]")!.getBoundingClientRect().top;
      return pgTop < cases;
    });
    expect(order, "statement + playground sit above the stale results").toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test(`${c.id}: the Notebook opens as a two-page book (statement left, playground right); a narrow journal stacks them`, async ({ page }) => {
    test.skip(isPhone(page), "phones: covered by the phone Notebook test");
    test.setTimeout(90_000);
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, `Book${Date.now() % 100000}`);
    await page.goto(`/quest/${c.id}`);
    const notebook = await openNotebook(page);
    // No saved layout: opens wide enough for the spread.
    expect((await notebook.boundingBox())!.width).toBeGreaterThanOrEqual(1100);
    const left = notebook.getByTestId("notebook-problem-page");
    const right = notebook.getByTestId("notebook-playground");
    await expect(left.getByTestId("notebook-lc-statement")).toBeVisible();
    await expect(right.getByTestId("playground")).toBeVisible();
    await expect(right.getByTestId("playground")).not.toHaveClass(/is-compact/);
    await expect(right.getByRole("heading", { name: "Playground" })).toBeVisible();
    await expect(notebook.getByRole("button", { name: "Playground", exact: true })).toHaveCount(0);
    const l = (await left.boundingBox())!, r = (await right.boundingBox())!;
    expect(r.x, "playground page is right of the statement page").toBeGreaterThanOrEqual(l.x + l.width);
    expect(Math.abs(r.y - l.y)).toBeLessThanOrEqual(2);
    await axeClean(page, "[data-testid=notebook-playground]");
    // The full playground works in the book too.
    const pg = right.getByTestId("playground");
    await c.predict(pg);
    await pg.getByRole("button", { name: "Check my answer" }).click();
    await expect(pg.getByTestId("pg-answer")).toContainText(c.answer);

    // Narrow journal: drag the dog-ear left until the journal is under the spread breakpoint; the pages stack.
    const grip = (await notebook.getByTestId("notebook-resize").boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x - 560, grip.y + grip.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await notebook.boundingBox())!.width).toBeLessThan(700);
    const l2 = (await left.boundingBox())!, r2 = (await right.boundingBox())!;
    expect(r2.y, "stacked: playground below the statement").toBeGreaterThanOrEqual(l2.y + l2.height);
    expect(Math.abs(r2.x - l2.x)).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test(`${c.id}: statement and playground stay inside the combat log and the Notebook at every size`, async ({ page }) => {
    test.skip(isPhone(page), "phones: covered by the phone Notebook test");
    test.setTimeout(150_000);
    await signIn(page, `PgFit${Date.now() % 100000}`);
    for (const [width, height] of [[1280, 800], [1536, 864], [1920, 1080], [2560, 1440]]) {
      for (const logWidth of [288, 448, 5000]) {
        await page.setViewportSize({ width, height });
        await page.evaluate((w) => localStorage.setItem("quest-coder:log-width", String(w)), logWidth);
        await page.goto(`/quest/${c.id}`);
        await expect(page.getByTestId("combat-log").getByTestId("log-playground").getByTestId("playground")).toBeVisible();
        for (const selector of ["[data-testid=combat-log] [data-testid=lc-statement]", "[data-testid=log-playground] [data-testid=playground]"]) {
          const fits = await page.evaluate(fitsCheck, { selector, container: "[data-testid=combat-log]" });
          expect(fits, `${c.id} ${selector} at ${width}x${height}, log ${logWidth}`).toEqual(FITS);
        }
      }
    }
    if (c.id === graphs.quests[0].id) {
      // The biggest map (8 × 8) in the narrowest combat log: the tiles share the width instead of poking out.
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => localStorage.setItem("quest-coder:log-width", "288"));
      await page.goto(`/quest/${c.id}`);
      const pg = page.getByTestId("log-playground").getByTestId("playground");
      for (const name of ["Add a column", "Add a row"]) {
        const add = pg.getByRole("button", { name, exact: true });
        while (await add.isEnabled()) await add.click();
      }
      await expect(pg.getByRole("group", { name: "Map, 8 rows by 8 columns" })).toBeVisible();
      const fits = await page.evaluate(fitsCheck, { selector: "[data-testid=log-playground] [data-testid=playground]", container: "[data-testid=combat-log]" });
      expect(fits, "8 × 8 map in a 288px combat log").toEqual(FITS);
    }
    // The Notebook shrunk to its smallest (drag the dog-ear far up-left): the stacked pages wrap inside the journal.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/quest/${c.id}`);
    const notebook = await openNotebook(page);
    await expect(notebook.getByTestId("notebook-playground").getByTestId("playground")).toBeVisible();
    const grip = (await notebook.getByTestId("notebook-resize").boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(10, 10, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await notebook.boundingBox())!.width).toBeLessThanOrEqual(330);
    for (const selector of ["[data-testid=notebook-lc-statement]", "[data-testid=notebook-playground] [data-testid=playground]"]) {
      const fits = await page.evaluate(fitsCheck, { selector, container: "[data-testid=quest-notebook]" });
      expect(fits, `${c.id} ${selector} in the smallest Notebook`).toEqual(FITS);
    }
  });

  test(`${c.id}: phone Notebook has Problem / Playground pages and the playground fits 390px`, async ({ page }) => {
    test.skip(!isPhone(page), "phone layout");
    test.setTimeout(90_000);
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, `PgPh${Date.now() % 100000}`);
    await page.goto(`/quest/${c.id}`);
    await expect(page.getByLabel("Python solution editor")).toBeVisible();
    await expect(page.getByTestId("open-worked-example")).toHaveCount(0);
    // The phone question strip keeps the statement and adds the way to the playground.
    const strip = page.getByTestId("phone-question-strip");
    await expect(strip.getByTestId("phone-question-plain")).toBeVisible();
    await expect(strip.getByTestId("phone-open-playground")).toBeVisible();

    // The Notebook toggle opens on the Problem page.
    const notebook = await openNotebook(page);
    const problemBtn = notebook.getByRole("button", { name: "Problem", exact: true });
    const playBtn = notebook.getByRole("button", { name: "Playground", exact: true });
    await expect(problemBtn).toHaveAttribute("aria-pressed", "true");
    await expect(notebook.getByTestId("notebook-lc-statement")).toBeVisible();
    await expect(notebook.getByTestId("notebook-playground")).toBeHidden();
    await playBtn.click();
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");
    const pg = notebook.getByTestId("notebook-playground").getByTestId("playground");
    await expect(pg).toBeVisible();
    await expect(notebook.getByTestId("notebook-lc-statement")).toBeHidden();
    await c.predict(pg);
    await pg.getByRole("button", { name: "Check my answer" }).click();
    await expect(pg.getByTestId("pg-answer")).toContainText(c.answer);
    // Switching pages keeps the playground's state.
    await problemBtn.click();
    await playBtn.click();
    await expect(pg.getByTestId("pg-answer")).toContainText("You got it.");
    const fits = await page.evaluate(fitsCheck, { selector: "[data-testid=notebook-playground] [data-testid=playground]", container: "[data-testid=quest-notebook]" });
    expect(fits, `${c.id} phone Notebook playground`).toEqual(FITS);
    expect((await pg.boundingBox())!.x + (await pg.boundingBox())!.width).toBeLessThanOrEqual(390);
    await axeClean(page, "[data-testid=notebook-playground]");
    await notebook.getByRole("button", { name: "Close" }).first().click();
    await expect(notebook).toHaveCount(0);

    // The strip's button opens the Notebook straight on the Playground page.
    await strip.getByTestId("phone-open-playground").click();
    await expect(page.getByTestId("quest-notebook").getByRole("button", { name: "Playground", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("quest-notebook").getByTestId("notebook-playground").getByTestId("playground")).toBeVisible();
    await page.getByTestId("quest-notebook").getByRole("button", { name: "Close" }).first().click();

    // The combat log (below the editor on phones) also carries the compact playground, inside 390px.
    const logFits = await page.evaluate(fitsCheck, { selector: "[data-testid=log-playground] [data-testid=playground]", container: "[data-testid=combat-log]" });
    expect(logFits, `${c.id} phone combat-log playground`).toEqual(FITS);
    expect(errors).toEqual([]);
  });
}
