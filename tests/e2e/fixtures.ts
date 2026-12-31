import { readFileSync } from "node:fs";
import { expect, test as base, type Browser, type BrowserContext } from "@playwright/test";

/**
 * Since Tutorial Island is released, every new player gets the first-login choice ("Where do you want to start?")
 * on the map. Specs that aren't about that choice import `test` from here: their browsers act as if the player
 * already answered (the per-browser fallback key `quest-coder:start-choice:<name>` reads as "forest"), so nothing is
 * saved on the server and the card never covers the map. Specs that test the choice import from @playwright/test.
 */
function skipStartChoice() {
  const getItem = Storage.prototype.getItem;
  Storage.prototype.getItem = function (this: Storage, key: string) {
    const value = getItem.call(this, key);
    return value === null && key.startsWith("quest-coder:start-choice:") ? "forest" : value;
  };
}

/**
 * Every quest plays a story the first time it's opened. On phones it covers the whole screen, so nothing under it can
 * be pressed. Specs that aren't about stories start as a player who has seen them all: `test.use({ stories: "seen" })`
 * (or `context.addInitScript(storiesSeen)` for specs that import `test` from @playwright/test).
 */
export function storiesSeen() {
  const getItem = Storage.prototype.getItem;
  Storage.prototype.getItem = function (this: Storage, key: string) {
    const value = getItem.call(this, key);
    return value === null && (key.startsWith("quest-coder:story-seen:") || key === "quest-coder:festival-arrival") ? "seen" : value;
  };
}

async function prepare(context: BrowserContext, stories: "play" | "seen") {
  await context.addInitScript(skipStartChoice);
  if (stories === "seen") await context.addInitScript(storiesSeen);
  return context;
}

export const test = base.extend<object, { browser: Browser; stories: "play" | "seen" }>({
  stories: ["play", { scope: "worker", option: true }],
  // Contexts the spec opens itself (multi-player specs) get the same treatment as the default one.
  browser: [async ({ browser, stories }, use) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (options) => prepare(await newContext(options), stories);
    browser.newPage = async (options) => (await browser.newContext(options)).newPage();
    await use(browser);
  }, { scope: "worker" }]
});

/**
 * Home is bulletin-first: the world map is wound up under the top bar until it's pulled down. Specs that use the
 * map open it first (the brass tab); it's a no-op when the map is already open (e.g. auto-opened in a party).
 */
export async function openMap(page: import("@playwright/test").Page) {
  const pull = page.getByTestId("map-pull");
  await base.expect(pull).toBeVisible();
  await base.expect(page.getByTestId("home-loader")).toHaveCount(0, { timeout: 10_000 });
  if ((await pull.getAttribute("aria-expanded")) !== "true") {
    // In a party the map drops open by itself a moment after load: clicking the tab mid-fall would wind it up again.
    const inParty = (await page.getByTestId("crew-seat").count()) > 0;
    if (inParty) await base.expect(pull).toHaveAttribute("aria-expanded", "true", { timeout: 4000 }).catch(() => undefined);
    if ((await pull.getAttribute("aria-expanded")) !== "true") await pull.click();
  }
  await base.expect(pull).toHaveAttribute("aria-expanded", "true");
  await base.expect(page.locator(".mq-home.is-open")).toHaveCount(1);
  // It lands with a small bounce that moves every pin: a click during it can miss. Wait until it has stopped.
  await page.locator(".mq-hm-sheet").evaluate((sheet) => new Promise<void>((resolve) => {
    let last = "", still = 0;
    const tick = () => {
      const now = (sheet as HTMLElement).style.transform;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 12) resolve(); else requestAnimationFrame(tick);
    };
    tick();
  }));
}

/**
 * The crew box (top bar): your party's heads live there and the party list, Leave party, Remove and the player
 * card sit in its drop-down menu. Opens it when closed (menus close on Esc, outside clicks and navigation).
 */
export async function openCrew(page: import("@playwright/test").Page) {
  const toggle = page.getByRole("button", { name: /^Account( and party)? menu$/ });
  await base.expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await base.expect(page.getByTestId("crew-menu")).toBeVisible();
}

export { expect, request } from "@playwright/test";
export type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Hashbury is released: errand 9's boss (Old Ned) now opens the Spun Vault, not Old Bramblehorn. Specs that need the
 * Vault open clear all nine errands (24 quests + 9 bosses) through the API with each pack's reference solution.
 * Retries on 429 (the run route is rate limited per player).
 */
const HASHBURY_NPCS = ["bramble", "fizzwick", "pennywhistle", "quill", "marta", "coo", "pepperpot", "rosalind", "ned"] as const;
type ServerChallenge = { id: string; solution: { code: string } };
export const HASHBURY_PACKS: { slug: string; quests: ServerChallenge[]; boss: ServerChallenge }[] = HASHBURY_NPCS.map((npc) =>
  JSON.parse(readFileSync(`content/server/hashbury-${npc}.json`, "utf8")));
export async function clearHashbury(page: import("@playwright/test").Page) {
  for (const pack of HASHBURY_PACKS) {
    for (const item of [...pack.quests, pack.boss]) {
      for (let attempt = 0; ; attempt++) {
        const r = await page.request.post("/api/run", { data: { source: item.solution.code, packSlug: pack.slug, challengeId: item.id, mode: "submit" } });
        if (r.status() === 429 && attempt < 8) { await page.waitForTimeout(Math.min(60, Number(r.headers()["retry-after"] ?? 5)) * 1000); continue; }
        const body = await r.json();
        if (!body.passed) throw new Error(`clearHashbury: ${item.id} did not pass (${r.status()}): ${JSON.stringify(body).slice(0, 300)}`);
        break;
      }
    }
  }
}

type Item = { id: string; solution: { code: string } };
/**
 * Seed a clear through the API with the reference solution. The run route allows 30 runs a minute per player, and
 * island specs seed several questlines, so a 429 is waited out instead of being read as a failed Submit.
 */
/**
 * POST /api/run, waiting out the per-player limits (30 runs a minute, 20 s of runner time a minute) the way a patient
 * player would: on 429, wait the server's retry-after and try again. Setup that clears several quests in a row through
 * the API hits these on a busy machine, and a refused run reads as `passed: undefined`.
 */
export async function postRun(request: import("@playwright/test").APIRequestContext, options: { data: Record<string, unknown> }) {
  for (let attempt = 0; ; attempt++) {
    const response = await request.post("/api/run", options);
    if (response.status() !== 429 || attempt >= 8) return response;
    await new Promise((resolve) => setTimeout(resolve, Math.min(60, Number(response.headers()["retry-after"] ?? 5)) * 1000));
  }
}

export async function submitPassing(page: import("@playwright/test").Page, packSlug: string, item: Item) {
  for (let attempt = 0; ; attempt++) {
    const r = await postRun(page.request, { data: { source: item.solution.code, packSlug, challengeId: item.id, mode: "submit" } });
    const body = await r.json();
    if (body.passed !== true) throw new Error(`${item.id} did not pass (${r.status()}): ${JSON.stringify(body).slice(0, 300)}`);
    return body;
  }
}

/**
 * Every Tutorial Island quest has a story (it plays first in the combat log) and a worked example. Close the boss intro
 * card if it shows, then skip the story so the combat log shows the question.
 */
export async function skipIntroAndStory(page: import("@playwright/test").Page) {
  // They open a moment after the page does, and one can follow another: wait for each (isVisible() never waits).
  const close = page.getByRole("button", { name: "Close boss intro" });
  const skip = page.getByTestId("story-strip").getByRole("button", { name: "Skip", exact: true });
  await base.expect(page.getByLabel("Python solution editor")).toBeVisible();
  for (let i = 0; i < 4; i++) {
    const next = close.or(skip).first();
    if (!(await next.waitFor({ state: "visible", timeout: i ? 1_000 : 3_000 }).then(() => true, () => false))) break;
    // The boss intro also closes by itself: a click that lost that race is fine, the check below has the last word.
    await next.click({ timeout: 2_000 }).catch(() => undefined);
  }
  await base.expect(close).toHaveCount(0);
  await base.expect(skip).toHaveCount(0);
}

/**
 * Before the first Run, a quest with a worked example shows the question card with its worked example
 * (`tutorial-request`), not the scene's preview: the scene only appears in the replay (app/page.tsx, `!activeTeaching`).
 */
export async function expectWorkedExampleBeforeRun(page: import("@playwright/test").Page, sceneTestId: string) {
  await expect(page.getByTestId("tutorial-request")).toBeVisible();
  await expect(page.getByTestId(sceneTestId)).toHaveCount(0);
}
