import { readFileSync,mkdirSync } from "node:fs";
import { test,expect,type Page,openMap } from "./fixtures";
const pack=JSON.parse(readFileSync("content/server/tutorial-island-picky-dragon.json","utf8"));
const q=pack.quests[0];
const evidence="docs/evidence/ui-position-fixes";mkdirSync(evidence,{recursive:true});
async function signIn(page:Page){
 await page.goto("/");await expect(page.getByTestId("session-loading")).toHaveCount(0);
 await page.getByLabel("User name").fill(`Ui${Date.now()}${Math.floor(Math.random()*100)}`);
 await page.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(page.getByText("Signed in as").first()).toBeVisible();
}
test("page scroll and wheel do not change map open state or sheet position; button still toggles",async({page},info)=>{
 await page.emulateMedia({reducedMotion:"reduce"});await signIn(page);await openMap(page);
 const tab=page.getByTestId("map-pull");const sheet=page.locator(".mq-hm-map");
 await expect(tab).toHaveAttribute("aria-expanded","true");
 const y=await sheet.evaluate(el=>el.getBoundingClientRect().top);
 await page.evaluate(()=>window.dispatchEvent(new WheelEvent("wheel",{deltaY:180})));
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 await page.waitForTimeout(200);
 await expect(tab).toHaveAttribute("aria-expanded","true");
 expect(Math.abs((await sheet.evaluate(el=>el.getBoundingClientRect().top))-y)).toBeLessThanOrEqual(1);
 await page.screenshot({path:`${evidence}/${info.project.name}-map-open-scrolled.png`});
 await tab.click();await expect(tab).toHaveAttribute("aria-expanded","false");
 await page.evaluate(()=>window.scrollTo(0,0));await page.mouse.wheel(0,-200);
 await expect(tab).toHaveAttribute("aria-expanded","false");
 await tab.click();await expect(tab).toHaveAttribute("aria-expanded","true");
});
test("real Submit Continue panel is viewport-centered and next quest remains usable",async({page},info)=>{
 await page.emulateMedia({reducedMotion:"reduce"});await signIn(page);
 await page.goto(`/?quest=${q.id}`);await expect(page.getByTestId("festival-arrival")).toHaveCount(1);
 const story=page.getByTestId("story-strip");await story.getByRole("button",{name:"Skip",exact:true}).click();
 await expect(story.getByTestId("festival-picture")).toHaveAttribute("data-stage","dragon");
 await story.getByRole("button",{name:"Skip",exact:true}).click();
 await page.getByLabel("Python solution editor").fill(q.solution.code);
 await page.getByRole("button",{name:"Submit all"}).click();
 const panel=page.getByTestId("completion-floating-panel");await expect(panel).toBeVisible({timeout:30000});
 const box=await panel.boundingBox();const width=page.viewportSize()!.width;
 await panel.screenshot({path:`${evidence}/${info.project.name}-completion.png`});
 expect(Math.abs(box!.x+box!.width/2-width/2)).toBeLessThanOrEqual(2);
 expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width);
 await panel.getByRole("button",{name:"Move to next quest",exact:true}).click();
 await expect(page).toHaveURL(new RegExp(pack.quests[1].id));
 await expect(page.getByLabel("Python solution editor")).toHaveValue(pack.quests[1].starterCode);
});
