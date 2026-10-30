import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, postRun, test } from "./fixtures";
const pack = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const shots = process.env.FOREST_SHOTS;
async function signIn(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("session-loading")).toHaveCount(0);
  await page.getByLabel("User name").fill(`Seed${Date.now() % 1000000}`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signed in as").first()).toBeVisible();
}
/**
 * Old Bramblehorn is LeetCode 70 word for word (presentation "interactive"): no story strip, and since the playground
 * integration (tests/e2e/problem-playground.spec.ts) no Worked example either. What stays covered here: the Seed finale
 * only follows a passing Submit (never a wrong Submit or a passing basic Run), the stairs replay, and idle persistence.
 */
async function openBoss(page: Page) {
  await signIn(page);
  for (const q of pack.quests) {
    const response = await postRun(page.request, {data:{source:q.solution.code,packSlug:pack.slug,challengeId:q.id,mode:"submit"}});
    expect((await response.json()).passed).toBe(true);
  }
  await page.goto(`/?quest=${pack.boss.id}`);
  await expect(page.getByTestId("combat-log").getByTestId("lc-statement")).toBeVisible();
}
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({path:`${shots}/${name}-${page.viewportSize()!.width}.png`});
}
for (const width of [1920,390]) test(`boss ${width}: playground instead of the worked example, success-only Seed finale`, async ({page})=>{
  await page.setViewportSize({width,height:width===390 ? 844 : 1080});
  await page.emulateMedia({reducedMotion:"reduce"});
  const errors: string[]=[]; page.on("pageerror",e=>errors.push(e.message));
  await openBoss(page);
  await expect(page.getByTestId("open-worked-example")).toHaveCount(0);
  await expect(page.getByTestId("worked-example")).toHaveCount(0);
  await expect(page.getByTestId("combat-log").getByTestId("log-playground").getByTestId("playground")).toBeVisible();
  await expect(page.getByTestId("forest-seed-planted")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect((await new AxeBuilder({page}).include("[data-testid=log-playground]").withTags(["wcag2a","wcag2aa"]).analyze()).violations).toEqual([]);
  await shot(page,"boss-playground");
  // Wrong Submit cannot plant the Seed, nor can a successful basic Run.
  await page.getByLabel("Python solution editor").fill("class Solution:\n    def climbStairs(self, n: int) -> int:\n        return 0\n");
  await page.getByRole("button",{name:"Submit Boss",exact:true}).click();
  await expect(page.getByTestId("submit-moment")).toContainText(/failed/i,{timeout:60000});
  await expect(page.getByTestId("forest-seed-planted")).toHaveCount(0);
  await page.getByLabel("Python solution editor").fill(pack.boss.solution.code);
  await page.getByRole("button",{name:"Run basic",exact:true}).click();
  await expect(page.getByTestId("cases-panel")).toBeVisible({timeout:60000});
  await expect(page.getByTestId("forest-seed-planted")).toHaveCount(0);
  await page.getByRole("button",{name:"View Animation",exact:true}).click();
  await expect(page.getByTestId("stairs-scene")).toBeVisible();
  await page.getByRole("button",{name:"Submit Boss",exact:true}).click();
  await expect(page.getByTestId("forest-seed-planted")).toBeVisible({timeout:60000});
  await shot(page,"seed-finale");
  await expect(page.getByTestId("forest-seed-planted")).toContainText("I was going to do that");
  expect(errors).toEqual([]);
});

test("boss draft persistence: edits save once, then the solve screen stays idle", async ({page}) => {
  await page.setViewportSize({width:1920,height:1080});
  await page.emulateMedia({reducedMotion:"reduce"});
  await openBoss(page);
  await page.getByLabel("Python solution editor").fill("# Still my editor\n" + pack.boss.starterCode);
  await expect.poll(async()=> (await (await page.request.get("/api/progress")).json()).progress.savedCode[pack.boss.id]).toContain("Still my editor");
  // Let the save acknowledgment/debounce settle before measuring an idle window.
  await page.waitForTimeout(1500);
  let saves=0;
  page.on("request", r=>{if(r.method()==="PUT" && r.url().includes("/api/progress")) saves++;});
  await page.waitForTimeout(5500);
  expect(saves).toBe(0);
});

test("Forest quest transitions appear after Submit, never basic Run; Mallow shows the cheapest climb",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await signIn(page);
  for(const [index,q] of pack.quests.entries()) {
    await page.goto(`/?quest=${q.id}`);
    const strip=page.getByTestId("story-strip");
    if(index===0) await expect(strip).toContainText("last Heartwood Seed");
    if(index===1) await expect(strip).toContainText("Pip sent you");
    if(index===2) {
      for(let i=0;i<6;i++) await strip.getByRole("button",{name:"Next ▶"}).click();
      await expect(strip).toContainText("Steps [4, 9, 2]: step 0, step 2, landing costs 4 + 2 = 6 pricks.");
      await shot(page,"mallow-cheapest");
    }
    await strip.getByRole("button",{name:"Skip"}).click();
    await expect(page.getByTestId("forest-clear-transition")).toHaveCount(0);
    await page.getByLabel("Python solution editor").fill(q.solution.code);
    await page.getByRole("button",{name:"Run basic",exact:true}).click();
    await expect(page.getByTestId("cases-panel")).toBeVisible({timeout:60000});
    await expect(page.getByTestId("forest-clear-transition")).toHaveCount(0);
    await page.getByRole("button",{name:"Submit all",exact:true}).click();
    await expect(page.getByTestId("forest-clear-transition")).toBeVisible({timeout:60000});
    await expect(page.getByTestId("forest-clear-transition")).toContainText(["Ulla","Mallow","Bramblehorn"][index]);
    const panel=await page.getByTestId("completion-floating-panel").boundingBox();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x+panel!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    if(page.viewportSize()!.width>=1280) {
      // Centered post-clear panel (Eric's correction): measured center within 2px, no longer pinned beside the editor.
      expect(Math.abs(panel!.x+panel!.width/2-page.viewportSize()!.width/2)).toBeLessThanOrEqual(2);
      expect(panel!.y+panel!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    }
    await shot(page,`transition-${index}`);
  }
});
