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

export { expect, request } from "@playwright/test";
export type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
