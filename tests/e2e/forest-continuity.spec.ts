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
async function openBoss(page: Page) {
  await signIn(page);
  for (const q of pack.quests) {
    const response = await postRun(page.request, {data:{source:q.solution.code,packSlug:pack.slug,challengeId:q.id,mode:"submit"}});
    expect((await response.json()).passed).toBe(true);
  }
  await page.goto(`/?quest=${pack.boss.id}`);
  // LeetCode 70 word for word (presentation "interactive"): no story strip to skip; the worked example stays opt-in.
  await expect(page.getByTestId("combat-log").getByTestId("lc-statement")).toBeVisible();
  await page.getByTestId("open-worked-example").click();
}
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({path:`${shots}/${name}-${page.viewportSize()!.width}.png`});
}
for (const width of [1920,390]) test(`worked example ${width}: stills, controls, success-only finale and submitted handoff`, async ({page})=>{
  await page.setViewportSize({width,height:width===390 ? 844 : 1080});
  await page.emulateMedia({reducedMotion:"reduce"});
  const errors: string[]=[]; page.on("pageerror",e=>errors.push(e.message));
  await openBoss(page);
  const example=page.getByTestId("worked-example");
  await expect(example).toHaveAttribute("data-playing","false");
  await expect(example.getByRole("button",{name:"Play",exact:true})).toBeDisabled();
  await expect(page.getByTestId("forest-seed-planted")).toHaveCount(0);
  await shot(page,"rules");
  for (let i=0;i<8;i++) {
    await expect(example).toHaveAttribute("data-beat",String(i));
    await expect(example.locator('[data-testid^="example-stair-"]')).toHaveCount(3);
    const still=await example.locator("svg").innerHTML(); await page.waitForTimeout(100);
    expect(await example.locator("svg").innerHTML()).toBe(still);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if (width===390) {const b=await example.boundingBox();expect(b!.y).toBeGreaterThanOrEqual(0);expect(b!.y+b!.height).toBeLessThanOrEqual(844);}
    await shot(page, i>=4 ? `algorithm-${i}` : `journey-${i}`);
    if(i<7) await example.getByRole("button",{name:"Next →"}).click();
  }
  await expect(example).toContainText("return b # 3");
  await expect(example).not.toContainText("You plant the Seed");
  expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa"]).analyze()).violations).toEqual([]);
  await example.getByRole("button",{name:"← Back"}).click();
  await expect(example).toHaveAttribute("data-beat","6");
  await example.getByRole("button",{name:"Replay",exact:true}).click();
  await expect(example).toHaveAttribute("data-beat","0");
  await example.getByRole("button",{name:"Skip"}).click();
  await expect(page.getByTestId("open-worked-example")).toHaveText("Replay worked example");
  await page.goto(`/?quest=${pack.boss.id}`);
  await expect(page.getByTestId("story-strip")).toHaveCount(0);
  await expect(page.getByTestId("open-worked-example")).toHaveText("Replay worked example");
  await expect(example).toHaveCount(0);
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
  const before=await page.getByTestId("stairs-scene").innerHTML();
  await page.getByTestId("open-worked-example").click();
  await expect(page.getByTestId("replay-view")).toHaveCount(0);
  await example.getByRole("button",{name:"Skip"}).click();
  await expect(page.getByTestId("stairs-scene")).toBeVisible();
  expect(await page.getByTestId("stairs-scene").innerHTML()).toBe(before);
  await page.getByRole("button",{name:"Submit Boss",exact:true}).click();
  await expect(page.getByTestId("forest-seed-planted")).toBeVisible({timeout:60000});
  await shot(page,"seed-finale");
  await expect(page.getByTestId("forest-seed-planted")).toContainText("I was going to do that");
  expect(errors).toEqual([]);
});

test("worked example keyboard loop, Done, focus restoration and idle persistence", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await openBoss(page);
  const example=page.getByTestId("worked-example");
  await expect(example.getByRole("button",{name:"Skip"})).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(example.getByRole("button",{name:"Replay",exact:true})).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(example.getByRole("button",{name:"Skip"})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(example).toHaveCount(0);
  await expect(page.getByTestId("open-worked-example")).toBeFocused();
  await page.keyboard.press("Enter");
  for(let i=0;i<7;i++) await example.getByRole("button",{name:"Next →"}).click();
  await example.getByRole("button",{name:"Done",exact:true}).click();
  await expect(example).toHaveCount(0);
  await expect(page.getByTestId("open-worked-example")).toBeFocused();
  await page.setViewportSize({width:1920,height:1080});
  await page.getByTestId("open-worked-example").click();
  await page.getByLabel("Python solution editor").fill("# Still my editor\n" + pack.boss.starterCode);
  await expect(example).toBeVisible();
  await example.getByRole("button",{name:"Skip"}).click();
  await expect.poll(async()=> (await (await page.request.get("/api/progress")).json()).progress.savedCode[pack.boss.id]).toContain("Still my editor");
  // Let the save acknowledgment/debounce settle before measuring an idle window.
  await page.waitForTimeout(1500);
  let saves=0;
  page.on("request", r=>{if(r.method()==="PUT" && r.url().includes("/api/progress")) saves++;});
  await page.waitForTimeout(5500);
  expect(saves).toBe(0);
});

test("optional Play advances naturally, Pause freezes motion, Replay resets", async({page})=>{
  await page.setViewportSize({width:1920,height:1080});
  await openBoss(page);
  const example=page.getByTestId("worked-example"), scene=example.locator("svg");
  await example.getByRole("button",{name:"Next →"}).click();
  await example.getByRole("button",{name:"Play",exact:true}).click();
  await expect.poll(()=>scene.getAttribute("data-progress")).not.toBe("1");
  await example.getByRole("button",{name:"Pause",exact:true}).click();
  await page.waitForTimeout(100); const held=await scene.innerHTML();
  await page.waitForTimeout(350); expect(await scene.innerHTML()).toBe(held);
  await example.getByRole("button",{name:"Play",exact:true}).click();
  await expect(example).toHaveAttribute("data-beat","2",{timeout:6000});
  await example.getByRole("button",{name:"Replay",exact:true}).click();
  await expect(example).toHaveAttribute("data-beat","0");
  await expect(example).toHaveAttribute("data-playing","false");
  await example.getByRole("button",{name:"Play",exact:true}).click();
  await expect(example).toHaveAttribute("data-beat","7",{timeout:45000});
  await expect(example).toHaveAttribute("data-playing","false",{timeout:10000});
  await expect(example).not.toContainText("You plant the Seed");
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
