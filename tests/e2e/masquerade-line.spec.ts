import { expect, test, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

/** The Masquerade Line in the combat log: a preview before the first Run, then the real replay, guest by guest. */
const dragon = JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json", "utf8"));
const wobble = JSON.parse(readFileSync("content/server/tutorial-island-wobblesworth.json", "utf8"));
const masq = JSON.parse(readFileSync("content/server/tutorial-island-masquerade.json", "utf8"));
const LOOK_AHEAD = "def first_uniq_char(s: str) -> int:\n    for i in range(len(s)):\n        if s[i] not in s[i + 1:]:\n            return i\n    return -1\n";

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function closeIntro(page: Page) {
  const close = page.getByRole("button", { name: "Close boss intro" });
  if (await close.isVisible({ timeout: 2_000 }).catch(() => false)) await close.click();
}

type Pack = { slug: string; quests: Array<{ id: string; solution: { code: string } }>; boss: { id: string; solution: { code: string } } };
async function clear(page: Page, pack: Pack, withBoss = true) {
  for (const item of withBoss ? [...pack.quests, pack.boss] : pack.quests) {
    let response = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
    // Seeding three questlines can use up the per-session runner-time share on a busy machine: wait it out.
    for (let tries = 0; response.status() === 429 && tries < 3; tries += 1) {
      await page.waitForTimeout(1_000 * Number(response.headers()["retry-after"] ?? 5));
      response = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
    }
    expect((await response.json()).passed, `${item.id} (${response.status()})`).toBe(true);
  }
}

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test("the boss previews the example line, then fills the tally book guest by guest and crowns guest 2", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, "Tally Keeper");
  await clear(page, dragon);
  await clear(page, wobble);
  await clear(page, masq, false);
  await page.goto(`/?quest=${masq.boss.id}`);
  await closeIntro(page);

  // Preview: the example's 12 guests and an empty book, no answer given away.
  const preview = page.getByTestId("masq-line");
  await expect(preview).toHaveAttribute("data-kind", "preview");
  await expect(preview).toHaveAttribute("aria-label", /Example line: 12 guests.*L O V E L E E T C O D E.*empty/);
  await expect(preview).not.toContainText("wins");
  await noSideScroll(page);

  await page.getByLabel("Python solution editor").fill(masq.boss.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });

  const scene = page.getByTestId("masq-line");
  await expect(scene).toHaveAttribute("data-kind", "start");
  const step = page.getByRole("button", { name: "Step ▶" });
  const kinds: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    await step.click();
    kinds.push((await scene.getAttribute("data-kind")) ?? "");
    if (i === 4) {
      // Guest 4 is the first copy: the changed tally goes green, and the editor follows the line that wrote it.
      await expect(scene).toContainText('Guest 4 wears L. Copied! book["l"] is now 2.');
      await expect(scene.getByTestId("masq-book").locator(".mq-mb-ent.is-hot")).toHaveAttribute("data-key", "l");
      await expect(page.getByText("Replay · line 5")).toBeVisible();
    }
    if (i === 12) {
      await expect(scene).toHaveAttribute("data-pass", "2");
      await expect(scene).toContainText("Pass 2 · looking for a 1");
    }
  }
  expect(kinds).toEqual([...Array(12).fill("write"), "look", "look", "look", "end"]);
  await expect(scene).toContainText("Guest 2 wins the Prize of Originality");
  await expect(scene).toHaveAttribute("aria-label", /Guest 2 wins.*Tally book: L 2, O 2, V 1, E 4/);
  await expect(scene.getByTestId("masq-guest-2")).toHaveClass(/is-win/);
  await expect(scene.getByTestId("masq-guest-0")).toHaveClass(/is-copied/);
  await noSideScroll(page);
});

test("looking only ahead: a failed Submit replays its case with no book and points at the copy", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, "Short Sighted Steward");
  await clear(page, dragon);
  await clear(page, wobble);
  await clear(page, masq, false);
  await page.goto(`/?quest=${masq.boss.id}`);
  await closeIntro(page);
  await page.getByLabel("Python solution editor").fill(LOOK_AHEAD);
  await page.getByRole("button", { name: /Submit/ }).first().click();
  const scene = page.getByTestId("masq-line");
  await expect(scene).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  await expect(scene).toHaveAttribute("data-kind", "end");
  await expect(scene).toContainText("One walk · no book");
  await expect(scene.getByTestId("masq-book")).toContainText("No tally book in your code.");
  await expect(scene).toContainText(/Your code crowned guest \d+ \([A-Z]\), but guests? [\d, ]+(and \d+ more )?wears? [A-Z] too/);
  await expect(scene.locator(".mq-mb-g.is-bad")).toHaveCount(1);
  await expect(scene.locator(".mq-mb-g.is-twin").first()).toBeVisible();
  await noSideScroll(page);
});

test("mini quests reuse the scene: the tally book quest fills its book, one-of-a-kind marks every 1", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, "Mini Masker");
  await clear(page, dragon);
  await clear(page, wobble);
  await clear(page, { ...masq, quests: masq.quests.slice(0, 4) }, false);
  const tally = masq.quests.find((q: { id: string }) => q.id === "masq-tally-book");
  const kind = masq.quests.find((q: { id: string }) => q.id === "masq-one-of-a-kind");

  await page.goto(`/?quest=${tally.id}`);
  await expect(page.getByTestId("masq-line")).toHaveAttribute("data-kind", "preview");
  await page.getByLabel("Python solution editor").fill(tally.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  const scene = page.getByTestId("masq-line");
  await expect(scene).toHaveAttribute("data-pass", "1");
  await expect(scene).toContainText("The tally book is full");

  await page.goto(`/?quest=${kind.id}`);
  await page.getByLabel("Python solution editor").fill(kind.solution.code);
  await page.getByRole("button", { name: "Run basic" }).click();
  await page.getByRole("button", { name: "View Animation" }).click({ timeout: 60_000 });
  await page.getByTestId("replay-view").getByRole("button", { name: /End/ }).first().click();
  await expect(scene).toContainText("found = [0,3,4,5,6]");
  await expect(scene.locator(".mq-mb-g.is-uniq")).toHaveCount(5);
});
