import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, openMap, test, type Page } from "./fixtures";

/**
 * Fixture builds only: the server renders the released errands 1 and 2, and the browser then swaps in the fixture errands
 * with the same n (app/page.tsx E2E_ERRAND_NS). That client-only swap is a React hydration text mismatch (#418) by design.
 * Production builds have no swap: hashbury-errands.spec.ts still requires zero page errors on the real packs.
 */
const FIXTURE_SWAP_HYDRATION = /Minified React error #418\b/;

/**
 * Hashbury scene player end to end on the NON-PRODUCTION fixture errand (n = 1, preview). Needs the fixture servers:
 * the app built with NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES=1 and started with QUEST_CODER_TEST_PACKS_DIR, the runner
 * with the fixture's private pack (see docs/HASHBURY.md "Scene player"). The spec injects the server's public
 * projection of the fixture pack (GET /api/packs/hashbury-fixture) and the test-only scene data; nothing of either is
 * in any build. Skipped when the fixture pack isn't served.
 */
test.setTimeout(300_000);

type Scene = { id: string; title: string; story: { title: string; caption: string }[]; worked: { frames: { title: string; result?: unknown }[] }; handoff: { nextId: string } };
const SCENE_IDS = ["hashbury-fixture-a", "hashbury-fixture-b", "boss-hashbury-fixture"] as const;
const scenes = SCENE_IDS.map((id) => JSON.parse(readFileSync(`tests/fixtures/hashbury-scenes/${id}.json`, "utf8")) as Scene);
const ANSWERS: Record<string, string> = {
  "hashbury-fixture-a": "def say_one() -> int:\n    return 1\n",
  "hashbury-fixture-b": "def on_wall(wall: list[int], x: int) -> bool:\n    return x in wall\n",
  "boss-hashbury-fixture": "def has_repeat(nums: list[int]) -> bool:\n    return len(set(nums)) != len(nums)\n"
};
const SHOTS = process.env.HASHBURY_UI_SHOTS ?? "test-results/hashbury-scenes-shots";
mkdirSync(SHOTS, { recursive: true });

/** Fetch the server's public projection of the test packs (never bundled) and inject them with the fixture scenes. */
async function inject(page: Page, slugs: string[] = ["hashbury-fixture"]) {
  const packs: unknown[] = [];
  for (const slug of slugs) {
    const res = await page.request.get(`/api/packs/${slug}`);
    test.skip(!res.ok(), `test pack ${slug} is not served (QUEST_CODER_TEST_PACKS_DIR unset)`);
    packs.push(await res.json());
  }
  await page.context().addInitScript(({ packs, scenes }) => {
    (window as unknown as Record<string, unknown>).__QUEST_CODER_TEST_PACKS__ = packs;
    (window as unknown as Record<string, unknown>).__QUEST_CODER_HASHBURY_FIXTURE_SCENES__ = scenes;
  }, { packs, scenes });
}

async function signIn(page: Page, name: string) {
  await page.goto("/?preview=hashbury");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(name);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toContainText(name);
}

async function noOverflow(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `horizontal overflow at ${where}`).toBeLessThanOrEqual(0);
}
async function shot(page: Page, name: string, size: string) {
  await page.screenshot({ path: `${SHOTS}/${name}-${size}.png` });
}

/** The solve screen's story: one complete still per frame (reduced motion), then Done. */
async function walkStory(page: Page, scene: Scene, size: string, capture: boolean) {
  const story = page.getByTestId("story-strip");
  await expect(story).toBeVisible();
  for (const [i, frame] of scene.story.entries()) {
    await expect(story).toHaveAttribute("data-beat", String(i));
    await expect(story.getByTestId("hashbury-story-picture")).toHaveAttribute("data-frame", String(i));
    await expect(story.getByTestId("story-caption")).toContainText(frame.caption.replace(/`/g, ""));
    await expect(story.locator("[data-object='fixture-keeper']")).toHaveCount(1);
    if (capture && i === 1) await shot(page, "1-story", size);
    await story.getByRole("button", { name: i === scene.story.length - 1 ? "Done" : "Next ▶" }).click();
  }
  await expect(story).toHaveCount(0);
}

async function walkWorked(page: Page, scene: Scene, size: string, capture: boolean) {
  await page.getByTestId("open-worked-example").click();
  const worked = page.getByTestId("hashbury-worked-example");
  await expect(worked).toBeVisible();
  await expect(worked).toContainText("Public example · not your code · no quest clear");
  if (capture) await shot(page, "3-worked", size);
  for (let i = 0; i < scene.worked.frames.length - 1; i++) await worked.getByRole("button", { name: "Next →" }).click();
  await expect(worked).toHaveAttribute("data-step", String(scene.worked.frames.length - 1));
  await expect(worked.getByTestId("hashbury-worked-count")).toContainText("Final scene — waits for Done");
  if (capture) await shot(page, "4-worked-final", size);
  const ret = await worked.getByTestId("hashbury-return").innerText();
  await worked.getByRole("button", { name: "Done" }).click();
  await expect(worked).toHaveCount(0);
  await expect(page.getByTestId("open-worked-example")).toBeFocused();
  return ret;
}

async function submit(page: Page, id: string) {
  const editor = page.getByLabel("Python solution editor");
  await editor.fill(ANSWERS[id]);
  await page.getByTestId("submit-button").click();
}

for (const size of ["1920", "390"] as const) {
  test(`fixture errand ${size}px: map → start → story → coding → worked → submit → payoff → handoff → boss plate`, async ({ page }) => {
    const phone = size === "390";
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1920, height: 1080 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = []; page.on("pageerror", (e) => { if (!FIXTURE_SWAP_HYDRATION.test(e.message)) errors.push(e.message); });
    await inject(page);
    await signIn(page, `HbUi${size}${Date.now() % 100000}`);
    await openMap(page);

    // Map: errand 1 is open with the pack's title; errand 2 (the real preview pack in this tab) is locked behind it; the gold route is drawn.
    const booth = page.getByRole("button", { name: "Hashbury, Boss 1, Bramble's Ticket Booth: Fixture Errand (test only), open", exact: true });
    await expect(booth).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Hashbury, Boss 2, Fizzwick's Alchemy: .*, locked$/ })).toHaveCount(1);
    await expect(page.getByTestId("hashbury-route")).toHaveCount(1);
    await booth.press("Enter");
    const card = page.getByRole("dialog", { name: "Fixture Errand (test only)" });
    await expect(card).toBeVisible();
    await expect(card).toContainText("Quest 1 · Fixture A: Say One");
    await expect(card).toContainText("Boss · Fixture Boss: Any Repeat?");
    await expect(card).toContainText("0/3 cleared");
    await expect(card.getByTestId("hashbury-card-lc")).toHaveText("LC 217 · Contains Duplicate");
    // Rewards are the pack's own steps (20 + 25 + 105 XP, 7 + 8 + 35 Gold, 1 Shard).
    await expect(card).toContainText("150 XP");
    await expect(card).toContainText("50 Gold");
    await shot(page, "0-map-card", size);
    await card.getByTestId("hashbury-start").click();

    // Quest A: story plays on first open, then coding with the scene card in the combat log (and the phone strip).
    await expect(page).toHaveURL(/\/quest\/hashbury-fixture-a$/);
    await walkStory(page, scenes[0], size, true);
    await noOverflow(page, "coding");
    if (phone) await expect(page.getByTestId("phone-question-plain")).toContainText("Return the number one.");
    await expect(page.getByTestId("question-card")).toContainText("Return the number one.");
    await expect(page.getByTestId("question-example")).toHaveText("{} → 1");
    await shot(page, "2-coding", size);
    expect(await walkWorked(page, scenes[0], size, true)).toBe("Return 1");
    await expect(page.getByTestId("hashbury-payoff")).toHaveCount(0);

    // Run (public cases) never pays off; only the real passing Submit does.
    await page.getByLabel("Python solution editor").fill(ANSWERS["hashbury-fixture-a"]);
    await page.getByRole("button", { name: /Run basic/ }).click();
    await expect(page.getByText("Basic checks passed.")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("hashbury-payoff")).toHaveCount(0);
    await submit(page, "hashbury-fixture-a");
    const payoff = page.getByTestId("hashbury-payoff");
    await expect(payoff).toBeVisible({ timeout: 60_000 });
    await expect(payoff).toHaveAttribute("data-kind", "tick");
    await expect(payoff.locator("[data-object='teaching-tick']")).toHaveCount(1);
    await expect(page.getByTestId("completion-moment")).toContainText("Fixture payoff for Fixture A: Say One");
    await expect(page.getByTestId("hashbury-handoff")).toContainText("on to the next fixture step");
    await noOverflow(page, "payoff");
    await shot(page, "5-payoff-tick", size);

    // Handoff → nextId (released in this preview tab and now unlocked).
    await page.getByTestId("completion-next").click();
    await expect(page).toHaveURL(/\/quest\/hashbury-fixture-b$/);
    await expect(page.getByTestId("story-strip")).toBeVisible();
    await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
    expect(await walkWorked(page, scenes[1], size, false)).toBe("Return False");
    await submit(page, "hashbury-fixture-b");
    await expect(page.getByTestId("hashbury-payoff")).toHaveAttribute("data-kind", "tick", { timeout: 60_000 });
    await expect(page.getByTestId("completion-next")).toHaveText("Continue: Fixture Boss: Any Repeat?");
    await page.getByTestId("completion-next").click();

    // Boss: finale cards (town card, not "next region"), then the stamp + brass plate 1 of 9 payoff; no Town Key.
    await expect(page).toHaveURL(/\/quest\/boss-hashbury-fixture$/);
    await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
    await submit(page, "boss-hashbury-fixture");
    const next = page.getByRole("button", { name: "Next →" });
    await expect(next).toBeVisible({ timeout: 60_000 });
    await next.click(); await next.click();
    await expect(page.getByTestId("finale-hashbury")).toContainText("Brass plate 1 of 9 on the Cubby Wall.");
    await expect(page.getByTestId("finale-hashbury")).toContainText("The next errand isn't open yet.");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const bossPayoff = page.getByTestId("hashbury-payoff");
    await expect(bossPayoff).toHaveAttribute("data-kind", "boss");
    await expect(bossPayoff.getByTestId("hashbury-plate")).toHaveText("1");
    await expect(bossPayoff.getByTestId("hashbury-town-key")).toHaveCount(0);
    await expect(bossPayoff.locator("[data-object='boss-stamp']")).toHaveCount(1);
    await expect(page.getByTestId("hashbury-plates")).toHaveAttribute("data-plates", "1");
    await noOverflow(page, "boss payoff");
    await shot(page, "6-payoff-boss", size);

    // nextId isn't released: Continue returns to the hub; the map shows the errand cleared and plate 1 on the wall.
    await expect(page.getByTestId("completion-next")).toHaveText("Back to the map");
    await page.getByTestId("completion-next").click();
    await openMap(page);
    await expect(page.getByRole("button", { name: "Hashbury, Boss 1, Bramble's Ticket Booth: Fixture Errand (test only), cleared", exact: true })).toHaveCount(1);
    await expect(page.getByTestId("hashbury-cubby-plates")).toHaveAttribute("data-plates", "1");
    // Errand 2 (the real preview pack) opens behind it, so the route now leads there.
    await expect(page.getByRole("button", { name: /^Hashbury, Boss 2, Fizzwick's Alchemy: .*, open$/ })).toHaveCount(1);
    await expect(page.getByTestId("hashbury-route")).toHaveCount(1);
    await shot(page, "7-handoff-map", size);

    // Quests page: Hashbury rows first (Region 1), in campaign order.
    await page.goto("/quests");
    const rows = page.locator(".mq-qtable tbody tr th[scope=row]");
    await expect(rows.nth(0)).toContainText("Fixture A: Say One");
    await expect(rows.nth(1)).toContainText("Fixture B: On the Wall?");
    await expect(rows.nth(2)).toContainText("Fixture Boss: Any Repeat?");
    await shot(page, "8-quests", size);
    expect(errors).toEqual([]);
  });
}

test("a locked errand can't be started from the map; opened directly it is practice (graded, nothing earned)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The backend's chain fixture is errand 2: locked until errand 1's boss (boss-hashbury-fixture) is cleared.
  await inject(page, ["hashbury-fixture", "hashbury-chain-fixture"]);
  await signIn(page, `HbLock${Date.now() % 100000}`);
  await openMap(page);
  const alchemy = page.getByRole("button", { name: "Hashbury, Boss 2, Fizzwick's Alchemy: Fixture Errand 2 (test only, chain), locked", exact: true });
  await expect(alchemy).toHaveCount(1);
  await expect(page.getByTestId("hashbury-route")).toHaveCount(1);
  await alchemy.press("Enter");
  const card = page.getByRole("dialog", { name: "Fixture Errand 2 (test only, chain)" });
  await expect(card.getByRole("button", { name: "Locked: clear Boss 1 first" })).toBeDisabled();
  await expect(card.getByTestId("hashbury-start")).toHaveCount(0);
  await page.goto("/quests");
  // Errand 1's Fixture A is open (no Practice button); errand 2's is locked: the only "Practice: Fixture A" row.
  const row = page.locator(".mq-qtable tbody tr").filter({ has: page.getByRole("button", { name: "Practice: Fixture A: Say One", exact: true }) });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveClass(/is-locked/);
  await expect(row.getByTestId("practice-reason")).toHaveText("Locked on the map until Fixture Boss: Any Repeat? is cleared · practice only, no rewards");
  await page.goto("/quest/hashbury-chain-fixture-a");
  await expect(page.getByLabel("Python solution editor")).toBeVisible();
  await expect(page.getByTestId("practice-notice")).toContainText("Practice: no rewards or campaign progress until Fixture Boss: Any Repeat? is cleared on the map.");
  await expect(page.getByTestId("submit-button")).toBeEnabled();
  await expect(page.getByTestId("story-strip")).toHaveCount(0);
  // The server is the authority: graded for real, flagged practice, nothing recorded.
  const res = await page.request.post("/api/run", { data: { source: ANSWERS["hashbury-fixture-a"], packSlug: "hashbury-chain-fixture", challengeId: "hashbury-chain-fixture-a", mode: "submit" } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect([body.passed, body.practice, body.reward ?? null]).toEqual([true, true, null]);
  expect(body.missing).toEqual(["boss-hashbury-fixture"]);
});

/** Round 4: the Notebook shows the help the server stored, without a re-open click. */
async function expectStoredHelp(page: Page, solutionLine: string) {
  const notebook = page.getByRole("button", { name: /quest notebook/i });
  await notebook.click();
  await page.getByRole("tab", { name: "Hints" }).click();
  await expect(page.getByText("Compare sizes.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Reveal (a|another) hint/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Solution" }).click();
  await expect(page.getByRole("heading", { name: "Solution revealed: free in practice" })).toBeVisible();
  await expect(page.getByTestId("solution-cost")).toHaveText(solutionLine);
  await expect(page.getByLabel("Reference solution")).toContainText("def has_repeat");
}
async function skipStoryIfShown(page: Page) {
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function progressNow(page: Page) {
  return (await (await page.request.get("/api/progress")).json()).progress as { cleared: Record<string, boolean>; rewards: { xp: number; gold: number; shards: number; grants: unknown[] }; attempts: Record<string, unknown[]>; activeDays?: Record<string, number>; hintsOpened: Record<string, number>; solutionOpened: Record<string, boolean>; practiceRevealed?: { hints: Record<string, number>; solutions: Record<string, boolean> } };
}

for (const size of ["1920", "390"] as const) {
  test(`practice ${size}px: Quests opens the locked fixture boss; a passing Submit shows the practice result, records nothing; unlocked, it pays off`, async ({ page }) => {
    const phone = size === "390";
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1920, height: 1080 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = []; page.on("pageerror", (e) => { if (!FIXTURE_SWAP_HYDRATION.test(e.message)) errors.push(e.message); });
    await inject(page);
    await signIn(page, `HbPrac${size}${Date.now() % 100000}`);
    const before = await progressNow(page);

    await page.goto("/quests");
    // Match the row by its own Practice button: errand 2's locked rows name the fixture boss in their reason.
    const row = page.locator(".mq-qtable tbody tr").filter({ has: page.getByRole("button", { name: "Practice: Fixture Boss: Any Repeat?", exact: true }) });
    await expect(row).toHaveClass(/is-locked/);
    await expect(row).toContainText("Locked");
    await expect(row.getByTestId("practice-reason")).toHaveText("Locked on the map until Fixture A: Say One and Fixture B: On the Wall? are cleared · practice only, no rewards");
    await row.getByRole("button", { name: "Practice: Fixture Boss: Any Repeat?" }).click();
    await expect(page).toHaveURL(/\/quest\/boss-hashbury-fixture$/);
    const notice = page.getByTestId("practice-notice");
    await expect(notice).toHaveText(/Practice: no rewards or campaign progress until Fixture A: Say One and Fixture B: On the Wall\? are cleared on the map\./);
    if (phone) await expect(page.getByTestId("practice-notice-phone")).toBeInViewport();
    else { await expect(notice).toBeInViewport(); await expect(page.getByTestId("practice-notice-phone")).toBeHidden(); }
    await expect(page.getByText("But but")).toHaveCount(0);
    await noOverflow(page, "practice notice");
    await shot(page, "9-practice-notice", size);

    // Practice help is free (round 3): the server answers `practice: true`, shows the text and stores nothing.
    await page.getByRole("button", { name: /quest notebook/i }).click();
    await page.getByRole("tab", { name: "Solution" }).click();
    await page.getByRole("button", { name: "I want to view the solution" }).click();
    await expect(page.getByTestId("solution-cost")).toContainText("While this question is locked on the map, help is free (practice).");
    await page.getByRole("tab", { name: "Hints" }).click();
    await page.getByRole("button", { name: "Reveal a hint" }).click();
    await expect(page.getByText("Compare sizes.")).toBeVisible();
    await expect(page.getByTestId("hint-cost")).toHaveText("Opened 1 of 1. Free in practice: nothing is recorded, so a later clear for credit still pays in full.");
    await page.getByRole("tab", { name: "Solution" }).click();
    await page.getByRole("button", { name: "I want to view the solution" }).click();
    await expect(page.getByTestId("solution-cost")).toContainText("This will show the reference solution. Free in practice");
    await page.getByRole("button", { name: "Reveal solution" }).click();
    await expect(page.getByRole("heading", { name: "Solution revealed: free in practice" })).toBeVisible();
    await expect(page.getByLabel("Reference solution")).toContainText("def has_repeat");
    await noOverflow(page, "practice help");
    await shot(page, "11-practice-help", size);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const helped = await progressNow(page);
    expect([helped.hintsOpened["boss-hashbury-fixture"] ?? 0, helped.solutionOpened["boss-hashbury-fixture"] ?? false]).toEqual([0, false]);
    // Round 4: the server stores practice help (labels only; the multipliers never read it).
    expect(helped.practiceRevealed).toEqual({ hints: { "boss-hashbury-fixture": 1 }, solutions: { "boss-hashbury-fixture": true } });

    // Reload: the help is still there, no re-open click.
    await page.reload();
    await expect(page.getByLabel("Python solution editor")).toBeVisible();
    await skipStoryIfShown(page);
    // After a reload the browser has no practice answer yet, so the solution line is the server-stored "seen" one.
    await expectStoredHelp(page, "Seen free in practice: it stays free and never makes a clear solution-assisted.");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    // Autosave (PUT /api/progress): the server's answer carries the practice help too.
    const put = page.waitForResponse((r) => r.url().endsWith("/api/progress") && r.request().method() === "PUT");
    await page.getByLabel("Python solution editor").fill("def has_repeat(items):\n    return False  # draft\n");
    const saved = await (await put).json();
    expect(saved.revealed.hints["boss-hashbury-fixture"]).toEqual(["Compare sizes."]);
    await expectStoredHelp(page, "Seen free in practice: it stays free and never makes a clear solution-assisted.");
    await shot(page, "12-practice-help-after-autosave", size);
    await page.getByRole("button", { name: "Close", exact: true }).click();

    await submit(page, "boss-hashbury-fixture");
    const practice = page.getByTestId("practice-result");
    await expect(practice).toBeVisible({ timeout: 60_000 });
    await expect(practice).toContainText("Practice · not counted");
    await expect(practice).toContainText("Every test passed.");
    await expect(practice).toContainText("Come back when it's unlocked to earn it");
    for (const id of ["hashbury-payoff", "completion-floating-panel", "completion-moment", "reward-toast", "finale-hashbury"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next →" })).toHaveCount(0);
    await noOverflow(page, "practice result");
    await shot(page, "10-practice-result", size);

    // Read back: nothing changed (no clear, rewards, grants, attempts or activity).
    const after = await progressNow(page);
    expect(after.cleared).toEqual(before.cleared);
    expect([after.rewards.xp, after.rewards.gold, after.rewards.shards, after.rewards.grants.length]).toEqual([before.rewards.xp, before.rewards.gold, before.rewards.shards, before.rewards.grants.length]);
    expect(after.attempts["boss-hashbury-fixture"] ?? []).toEqual([]);
    expect(after.activeDays ?? {}).toEqual(before.activeDays ?? {});

    // Clear the requirements for real; the same quest now pays off (stamp + plate 1), no longer practice.
    for (const id of ["hashbury-fixture-a", "hashbury-fixture-b"]) {
      const res = await page.request.post("/api/run", { data: { source: ANSWERS[id], packSlug: "hashbury-fixture", challengeId: id, mode: "submit" } });
      const body = await res.json();
      expect([body.passed, body.practice]).toEqual([true, false]);
    }
    await page.goto("/quest/boss-hashbury-fixture");
    await expect(page.getByLabel("Python solution editor")).toBeVisible();
    await page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByTestId("practice-notice")).toHaveCount(0);
    // Unlocked: help seen in practice shows without a re-open click and stays free.
    await expectStoredHelp(page, "Seen free in practice: it stays free and never makes a clear solution-assisted.");
    await page.getByRole("tab", { name: "Hints" }).click();
    await expect(page.getByTestId("hint-seen-free")).toHaveText("Hint 1 was seen free in practice and stays free.");
    await noOverflow(page, "unlocked help");
    await shot(page, "13-unlocked-help", size);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await submit(page, "boss-hashbury-fixture");
    const next = page.getByRole("button", { name: "Next →" });
    await expect(next).toBeVisible({ timeout: 60_000 });
    await next.click(); await next.click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByTestId("hashbury-payoff")).toHaveAttribute("data-kind", "boss");
    await expect(page.getByTestId("hashbury-plate")).toHaveText("1");
    await expect(page.getByTestId("practice-result")).toHaveCount(0);
    const cleared = await progressNow(page);
    expect(cleared.cleared["boss-hashbury-fixture"]).toBe(true);
    // The practice hint and solution cost nothing: the credited clear is unassisted.
    expect([cleared.hintsOpened["boss-hashbury-fixture"] ?? 0, cleared.solutionOpened["boss-hashbury-fixture"] ?? false]).toEqual([0, false]);
    await expect(page.getByText(/Solution-assisted clear|Hint-assisted clear/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("a locked Spun Vault quest opens from Quests as practice and its passing Submit earns nothing", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const vault = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8")) as { slug: string; quests: { id: string; title: string; solution: { code: string } }[] };
  const q = vault.quests[0];
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`VaultPrac${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
  const before = await progressNow(page);
  await page.goto("/quests");
  const row = page.locator(".mq-qtable tbody tr", { hasText: q.title }).first();
  await expect(row).toHaveClass(/is-locked/);
  await expect(row.getByTestId("practice-reason")).toContainText("practice only, no rewards");
  await row.getByRole("button", { name: `Practice: ${q.title}` }).click();
  await expect(page).toHaveURL(new RegExp(`/quest/${q.id}$`));
  await expect(page.getByTestId("practice-notice")).toContainText("Practice: no rewards or campaign progress until");
  await page.getByLabel("Python solution editor").fill(q.solution.code);
  await page.getByTestId("submit-button").click();
  await expect(page.getByTestId("practice-result")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("completion-floating-panel")).toHaveCount(0);
  const after = await progressNow(page);
  expect(after.cleared).toEqual(before.cleared);
  expect(after.rewards.xp).toBe(before.rewards.xp);
});

test("worked example autoplay at Forest pacing, Pause freezes, keyboard, and axe on story + worked", async ({ page }) => {
  await inject(page);
  await signIn(page, `HbPlay${Date.now() % 100000}`);
  // Clear quests A and B through the real API so the boss opens (its story then plays on first open).
  for (const id of ["hashbury-fixture-a", "hashbury-fixture-b"]) {
    const res = await page.request.post("/api/run", { data: { source: ANSWERS[id], packSlug: "hashbury-fixture", challengeId: id, mode: "submit" } });
    expect((await res.json()).passed, id).toBe(true);
  }
  await page.goto("/quest/boss-hashbury-fixture");
  const story = page.getByTestId("story-strip");
  await expect(story).toBeVisible();
  const storyAxe = await new AxeBuilder({ page }).include("[data-testid='story-strip']").analyze();
  expect(storyAxe.violations.map((v) => v.id)).toEqual([]);
  await story.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(story).toHaveCount(0);
  await page.getByTestId("open-worked-example").click();
  const worked = page.getByTestId("hashbury-worked-example");
  await worked.getByRole("button", { name: "Play", exact: true }).click();
  await expect(worked).toHaveAttribute("data-playing", "true");
  // One frame lasts 5200 ms: still on frame 0 after 4 s, on frame 1 by 6.5 s, frame 2 starts at 10.4 s.
  await page.waitForTimeout(4000);
  await expect(worked).toHaveAttribute("data-step", "0");
  await page.waitForTimeout(2500);
  await expect(worked).toHaveAttribute("data-step", "1");
  await expect(worked).toHaveAttribute("data-step", "2", { timeout: 6000 });
  await page.waitForTimeout(1200);
  await worked.getByRole("button", { name: "Pause" }).click();
  await expect(worked).toHaveAttribute("data-playing", "false");
  const pointer = worked.locator("[data-object='pointer']");
  const frozen = await pointer.getAttribute("transform");
  expect(frozen, "mid-move: between slot 0 and slot 1").not.toBe("translate(117 128)");
  await page.waitForTimeout(800);
  expect(await pointer.getAttribute("transform")).toBe(frozen);
  await worked.focus();
  await page.keyboard.press("ArrowRight");
  await expect(worked).toHaveAttribute("data-step", "3");
  await page.keyboard.press("ArrowLeft");
  await expect(worked).toHaveAttribute("data-step", "2");
  // Manual steps land on complete stills: the pointer is at slot 1.
  await expect(pointer).toHaveAttribute("transform", "translate(117 128)");
  const workedAxe = await new AxeBuilder({ page }).include("[data-testid='hashbury-worked-example']").analyze();
  expect(workedAxe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(worked).toHaveCount(0);
  // Under reduced motion there is no Play button and every frame is a complete still.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("open-worked-example").click();
  await expect(page.getByTestId("hashbury-worked-example").getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("hashbury-worked-count")).toContainText("Still frames");
});
