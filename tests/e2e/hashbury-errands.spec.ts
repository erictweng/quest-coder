import { mkdirSync, readFileSync } from "node:fs";
import { expect, openMap, type Page, postRun, test } from "./fixtures";
import { endSentence } from "../../lib/hashbury";

/**
 * Hashbury errands 1–9 end to end on the REAL released packs (no fixture build, no test packs, no preview flag): the
 * production build started normally, the runner on the non-production private pack (public Run cases = Submit cases). Reference code is read here from content/server (test-side only; the
 * server packs are never in the browser bundle). Not in the default projects: run with a config that serves the app
 * and runner (see .data/hb-errands.config.ts in the Hashbury errands PR notes).
 */
test.setTimeout(1_200_000);

type Challenge = { id: string; title: string; solution: { code: string } };
type ServerPack = { slug: string; title: string; hashbury: { n: number }; quests: Challenge[]; boss: Challenge };
type Scene = { id: string; story: { caption: string }[]; worked: { frames: unknown[] }; handoff: { nextId: string } };

const NPCS = ["bramble", "fizzwick", "pennywhistle", "quill", "marta", "coo", "pepperpot", "rosalind", "ned"] as const;
const BUILDINGS = ["Bramble's Ticket Booth", "Fizzwick's Alchemy", "Pennywhistle's Shop", "Post Office", "The Hungry Hog", "Pigeon Loft", "The Gilded Ladle", "Queen's Garden", "Old Ned's Ferry"];
const PACKS: ServerPack[] = NPCS.map((npc) => JSON.parse(readFileSync(`content/server/hashbury-${npc}.json`, "utf8")) as ServerPack);
const scene = (id: string) => JSON.parse(readFileSync(`content/teaching/hashbury/${id}.json`, "utf8")) as Scene;
const SHOTS = process.env.HASHBURY_ERRAND_SHOTS ?? "test-results/hashbury-errands-shots";
mkdirSync(SHOTS, { recursive: true });

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}
async function noOverflow(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `horizontal overflow at ${where}`).toBeLessThanOrEqual(0);
}
async function skipStoryIfShown(page: Page) {
  // The story mounts a moment after the editor on a first open: wait for it briefly before deciding it's absent.
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true });
  await page.getByLabel("Python solution editor").waitFor();
  if (await skip.waitFor({ timeout: 4000 }).then(() => true, () => false)) await skip.click();
  await expect(page.getByTestId("story-strip")).toHaveCount(0);
}
/** Submit in the browser; a real player who hits the per-session run limit (30/min, 20 s of runner time/min) waits. */
async function submitInEditor(page: Page, code: string) {
  await page.getByLabel("Python solution editor").fill(code);
  for (let attempt = 0; attempt < 4; attempt++) {
    const done = page.waitForResponse((r) => r.url().endsWith("/api/run") && r.request().method() === "POST", { timeout: 120_000 });
    await page.getByTestId("submit-button").click();
    const res = await done;
    if (res.status() !== 429) return;
    await page.waitForTimeout((Number(res.headers()["retry-after"] ?? "15") + 1) * 1000);
  }
  throw new Error("still rate limited after 4 Submits");
}
/** Credit a quest through the real run route (unlocked, so not practice), waiting out the run limit like a player. */
async function clearByApi(page: Page, pack: ServerPack, c: Challenge) {
  let res = await postRun(page.request, { data: { source: c.solution.code, packSlug: pack.slug, challengeId: c.id, mode: "submit" } });
  for (let attempt = 0; res.status() === 429 && attempt < 4; attempt++) {
    await page.waitForTimeout((Number(res.headers()["retry-after"] ?? "15") + 1) * 1000);
    res = await postRun(page.request, { data: { source: c.solution.code, packSlug: pack.slug, challengeId: c.id, mode: "submit" } });
  }
  expect(res.status(), c.id).toBe(200);
  const body = await res.json();
  expect([c.id, body.passed, body.practice ?? false]).toEqual([c.id, true, false]);
}

test("errands 1–9 at 1920px: map card → story → worked example → Submit → tick → handoff; every boss plates n of 9; Town Key on 8; finale opens the Spun Vault", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, `HbErr${Date.now() % 100000}`);

  // Practice on a real errand: errand 5's boss, opened from Quests while errand 1 is uncleared, is graded but credited nothing.
  const marta = PACKS[4];
  await page.goto("/quests");
  const lockedRow = page.locator(".mq-qtable tbody tr").filter({ has: page.getByRole("button", { name: `Practice: ${marta.boss.title}`, exact: true }) });
  await expect(lockedRow).toHaveCount(1);
  await expect(lockedRow).toHaveClass(/is-locked/);
  const practice = await (await postRun(page.request, { data: { source: marta.boss.solution.code, packSlug: marta.slug, challengeId: marta.boss.id, mode: "submit" } })).json();
  expect([practice.passed, practice.practice]).toEqual([true, true]);
  const fresh = (await (await page.request.get("/api/progress")).json()).progress;
  expect(Object.keys(fresh.cleared ?? {})).toEqual([]);

  for (const [i, pack] of PACKS.entries()) {
    const n = i + 1;
    expect(pack.hashbury.n).toBe(n);
    const [q1, q2] = pack.quests;
    await page.goto("/");
    await openMap(page);
    const stop = page.getByRole("button", { name: `Hashbury, Boss ${n}${n === 9 ? " (finale)" : ""}, ${BUILDINGS[i]}: ${pack.title}, open`, exact: true });
    await expect(stop, `errand ${n} map stop`).toHaveCount(1);
    await stop.press("Enter");
    const card = page.getByRole("dialog", { name: pack.title });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`Quest 1 · ${q1.title}`);
    await expect(card).toContainText(`Boss · ${pack.boss.title}`);
    await card.getByTestId("hashbury-start").click();

    // Quest 1: story (first frame's caption) → coding with the card → worked example to its final frame → Submit.
    await expect(page).toHaveURL(new RegExp(`/quest/${q1.id}$`));
    const s1 = scene(q1.id);
    const story = page.getByTestId("story-strip");
    await expect(story).toBeVisible();
    await expect(story.getByTestId("story-caption")).toContainText(s1.story[0].caption.replace(/`/g, ""));
    await skipStoryIfShown(page);
    await expect(page.getByTestId("question-card")).toBeVisible();
    await expect(page.getByTestId("practice-notice")).toHaveCount(0);
    await noOverflow(page, `${q1.id} coding`);
    await page.screenshot({ path: `${SHOTS}/e${n}-${q1.id}-coding-1920.png` });
    await page.getByTestId("open-worked-example").click();
    const worked = page.getByTestId("hashbury-worked-example");
    await expect(worked).toBeVisible();
    for (let f = 0; f < s1.worked.frames.length - 1; f++) await worked.getByRole("button", { name: "Next →" }).click();
    await expect(worked.getByTestId("hashbury-worked-count")).toContainText("Final scene — waits for Done");
    await worked.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("hashbury-payoff")).toHaveCount(0);
    await submitInEditor(page, q1.solution.code);
    const tick = page.getByTestId("hashbury-payoff");
    await expect(tick).toBeVisible({ timeout: 90_000 });
    await expect(tick).toHaveAttribute("data-kind", "tick");
    await expect(page.getByTestId("completion-next")).toHaveText(`Continue: ${q2.title}`);
    await page.getByTestId("completion-next").click();
    await expect(page).toHaveURL(new RegExp(`/quest/${q2.id}$`));

    // The rest of the teaching quests through the run route, then the boss in the browser.
    for (const q of pack.quests.slice(1)) await clearByApi(page, pack, q);
    await page.goto(`/quest/${pack.boss.id}`);
    await skipStoryIfShown(page);
    await expect(page.getByTestId("practice-notice")).toHaveCount(0);
    await submitInEditor(page, pack.boss.solution.code);
    const next = page.getByRole("button", { name: "Next →" });
    await expect(next).toBeVisible({ timeout: 90_000 });
    await next.click(); await next.click();
    await expect(page.getByTestId("finale-hashbury")).toContainText(`Brass plate ${n} of 9 on the Cubby Wall${n === 8 ? " · the Town Key" : ""}.`);
    if (n !== 8) await expect(page.getByTestId("finale-hashbury")).not.toContainText("Town Key");
    // Card 3 names the next quest: the next errand's first quest, or after errand 9 (released) the Spun Vault's first.
    await expect(page.getByTestId("finale-hashbury")).toContainText(n < 9 ? `Next in Hashbury: ${endSentence(PACKS[n].quests[0].title)}` : "Next in Hashbury: The keeper's ledger.");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const payoff = page.getByTestId("hashbury-payoff");
    await expect(payoff).toHaveAttribute("data-kind", n === 9 ? "finale" : n === 8 ? "key" : "boss");
    await expect(payoff.getByTestId("hashbury-plate")).toHaveText(String(n));
    await expect(payoff.getByTestId("hashbury-town-key")).toHaveCount(n === 8 ? 1 : 0);
    await expect(page.getByTestId("hashbury-plates")).toHaveAttribute("data-plates", String(n));
    await noOverflow(page, `${pack.boss.id} payoff`);
    await page.screenshot({ path: `${SHOTS}/e${n}-${pack.boss.id}-payoff-1920.png` });
    // Handoff: the next errand's quest 1, or (errand 9, released) the Spun Vault's first quest: the finale opens the Vault.
    await expect(page.getByTestId("completion-next")).toHaveText(n < 9 ? `Continue: ${PACKS[n].quests[0].title}` : "Continue: The keeper's ledger");
  }

  // All nine cleared: nine plates and the Town Key on the Cubby Wall; the Vault is open from the finale (no Old Bramblehorn needed).
  await page.goto("/");
  await openMap(page);
  await expect(page.getByTestId("hashbury-cubby-plates")).toHaveAttribute("data-plates", "9");
  await page.goto("/quests");
  // Released finale: the Vault's first quest is open (no Old Bramblehorn), so it offers Start, not Practice.
  await expect(page.getByRole("button", { name: /^Start: .*keeper/i }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Practice: .*keeper/i })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("errands 1–9 at 390px: quest 1 and the boss open (practice where locked) with no overflow; the worked example is a dialog", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, `HbPh${Date.now() % 100000}`);
  for (const [i, pack] of PACKS.entries()) {
    for (const c of [pack.quests[0], pack.boss]) {
      await page.goto(`/quest/${c.id}`);
      await skipStoryIfShown(page);
      await expect(page.getByLabel("Python solution editor")).toBeVisible();
      await expect(page.getByTestId("phone-question-plain")).toBeVisible();
      await noOverflow(page, `${c.id} phone coding`);
      await page.screenshot({ path: `${SHOTS}/e${i + 1}-${c.id}-coding-390.png` });
      if ((c as { presentation?: string }).presentation === "interactive") {
        // LeetCode's own text + playground (Pennywhistle's Two Sum boss): the playground replaces the worked example.
        await expect(page.getByTestId("open-worked-example")).toHaveCount(0);
        await expect(page.getByTestId("phone-open-playground")).toBeVisible();
        continue;
      }
      await page.getByTestId("open-worked-example").click();
      const worked = page.getByTestId("hashbury-worked-example");
      await expect(worked).toBeVisible();
      await noOverflow(page, `${c.id} phone worked`);
      await page.screenshot({ path: `${SHOTS}/e${i + 1}-${c.id}-worked-390.png` });
      await page.keyboard.press("Escape");
      await expect(worked).toHaveCount(0);
    }
  }
  expect(errors).toEqual([]);
});
