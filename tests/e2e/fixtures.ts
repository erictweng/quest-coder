import { test as base, type Browser, type BrowserContext } from "@playwright/test";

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

async function prepare(context: BrowserContext) {
  await context.addInitScript(skipStartChoice);
  return context;
}

export const test = base.extend<object, { browser: Browser }>({
  // Contexts the spec opens itself (multi-player specs) get the same treatment as the default one.
  browser: [async ({ browser }, use) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (options) => prepare(await newContext(options));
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
