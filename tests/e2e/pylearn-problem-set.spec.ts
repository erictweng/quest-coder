import { readFileSync } from "node:fs";
import { expect, type Page, test } from "./fixtures";
import { parseInline, plainText } from "../../lib/leetcode-text";
import { categoryId } from "../../lib/quest-list";

/**
 * Problem sets imported from roycekim99/pylearn (scripts/pylearn_import): every pylearn quest opens from the Quests
 * page's Category filter, shows Royce's statement with his credit (not "LeetCode's, word for word") plus the LeetCode
 * link, and its worked solution passes Run basic. One quest per pack also clears on Submit.
 */
const packs = ["problems-two-pointers", "problems-sliding-window", "problems-stack", "problems-binary-search", "problems-intervals", "problems-greedy", "problems-bit-manipulation", "problems-math-geometry", "problems-heap", "problems-backtracking", "problems-tries", "problems-1d-dp", "problems-2d-dp", "problems-graphs-pylearn", "problems-advanced-graphs"].map((slug) => JSON.parse(readFileSync(`content/server/${slug}.json`, "utf8")));
const say = (text: string) => plainText(parseInline(text));
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const nav = (page: Page) => page.getByRole("navigation", { name: isPhone(page) ? "Main (phone)" : "Main", exact: true });

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

/** Submit (always graded by the runner), waiting out the per-player runner budget (a product rule) if it trips. */
async function submit(page: Page) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const response = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST", { timeout: 90_000 });
    await page.getByRole("button", { name: "Submit all" }).click();
    const r = await response;
    if (r.status() !== 429) return r.json();
    await page.waitForTimeout(5_000);
  }
  throw new Error("Submit stayed rate limited");
}

for (const pack of packs) {
  test(`${pack.title}: every pylearn quest shows Royce's credited statement and its worked solution passes Run`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
    await signIn(page, `Py${Date.now() % 100000}`);
    await nav(page).getByRole("button", { name: "Quests" }).click();
    await page.getByLabel("Category").selectOption({ label: pack.problemSet.category });
    // A category can also hold region quests and other packs (Graphs, 1-D DP, Binary Search): every quest of this pack
    // has its own row there.
    const rows = page.getByRole("table").locator("tbody tr:not(.mq-qtable__empty)");
    const start = (title: string) => page.getByRole("button", { name: `Start: ${title}`, exact: true });
    for (const quest of pack.quests) await expect(rows.filter({ has: start(quest.title) })).toHaveCount(1);

    for (const [i, quest] of pack.quests.entries()) {
      const lc = quest.leetcode;
      await test.step(quest.id, async () => {
        // The solve screen has no main nav: come back to the filtered Quests page by URL.
        if (i > 0) await page.goto(`/quests?category=${categoryId(pack.problemSet.category)}`);
        await start(quest.title).click();
        await expect(page).toHaveURL(new RegExp(`/quest/${quest.id}$`));
        const editor = page.getByLabel("Python solution editor");
        await expect(editor).toHaveValue(quest.starterCode);
        const statement = page.getByTestId("combat-log").getByTestId("lc-statement");
        await expect(statement.getByTestId("lc-title")).toHaveText(`${lc.number}. ${lc.title}`);
        await expect(statement.getByTestId("lc-paragraphs").locator("p")).toHaveText(lc.statement.map(say));
        await expect(statement.getByTestId("lc-example")).toHaveCount(lc.examples.length);
        await expect(statement.getByTestId("lc-constraints").locator("li")).toHaveText(lc.constraints.map(say));
        const source = statement.getByTestId("lc-source");
        // The pylearn link carries a screen-reader "(new tab)", so check the text around it.
        await expect(source).toContainText("Problem text by Royce Kim (pylearn");
        await expect(source).toContainText(`, MIT), based on LeetCode ${lc.number}.`);
        await expect(source).not.toContainText("word for word");
        await expect(source.getByRole("link", { name: /pylearn/ })).toHaveAttribute("href", "https://github.com/roycekim99/pylearn");
        await expect(source.getByRole("link", { name: /Open on LeetCode/ })).toHaveAttribute("href", `https://leetcode.com/problems/${lc.slug}/`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

        await editor.fill(quest.solution.code);
        // Run basic grades in the browser (Pyodide; the server is only its fallback), so there is no request to wait on.
        await page.getByRole("button", { name: "Run basic" }).click();
        await expect(page.getByTestId("combat-log").getByText("Basic checks passed.")).toBeVisible({ timeout: 90_000 });
        if (i === 0) await page.screenshot({ path: `test-results/pylearn-${pack.slug}-${page.viewportSize()?.width}.png` });
      });
    }

    // One Submit per pack on the real runner path: the hidden cases pass and the quest pays its rewards.
    const quest = pack.quests[0];
    await page.goto(`/quest/${quest.id}`);
    // Wait for the saved draft to load before typing: filling earlier gets overwritten by the restore, and Submit then
    // grades the starter code (seen as 3 wrong answers on a phone run).
    await expect(page.getByTestId("session-loading")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const editor = page.getByLabel("Python solution editor");
    await expect(editor).toHaveValue(/class Solution/);
    await editor.fill(quest.solution.code);
    await expect(editor).toHaveValue(quest.solution.code);
    const body = await submit(page);
    const failed = (body.cases ?? []).filter((c: { status: string }) => c.status !== "passed").map((c: { caseId: string; status: string; error?: string }) => [c.caseId, c.status, c.error]);
    expect(body.passed, JSON.stringify({ failed, error: body.error, status: body.status })).toBe(true);
    expect(body.reward).toMatchObject({ challengeId: quest.id, xp: quest.rewards.xp, gold: quest.rewards.gold });
    expect(errors).toEqual([]);
  });
}
