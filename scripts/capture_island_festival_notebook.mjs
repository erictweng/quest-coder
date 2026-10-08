// Supplemental visual capture against the isolated, already-running festival test server.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const output='docs/evidence/island-festival/integration/browser';
mkdirSync(output,{recursive:true});
const browser=await chromium.launch();
try {
  const context=await browser.newContext({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
  const page=await context.newPage();
  await page.goto('http://localhost:3194/');
  await page.getByLabel('User name').fill(`Notebook${Date.now()}`);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByText('Signed in as').first().waitFor();
  await page.goto('http://localhost:3194/?quest=dragon-chests-wanted');
  await page.getByLabel('Python solution editor').waitFor();
  await page.getByTestId('story-strip').getByRole('button',{name:'Skip',exact:true}).click();
  if(await page.getByTestId('story-strip').count()) await page.getByTestId('story-strip').getByRole('button',{name:'Skip',exact:true}).click();
  for(const width of [1920,390]) {
    await page.setViewportSize({width,height:width===390?844:1080});
    await page.getByRole('button',{name:'Open quest notebook'}).click();
    await page.getByRole('tab',{name:'Question',exact:true}).click();
    await page.getByTestId('notebook-question-card').waitFor();
    await page.screenshot({path:`${output}/notebook-${width}.png`});
    await page.getByRole('tab',{name:'Solution',exact:true}).click();
    await page.getByText('Solution is hidden',{exact:true}).waitFor();
    if(await page.getByLabel('Reference solution').count()) throw Error('Source gate leaked');
    await page.screenshot({path:`${output}/source-gate-${width}.png`});
    await page.getByTestId('quest-notebook').getByRole('button',{name:'Close',exact:true}).click();
  }
  console.log('PASS Notebook/Source gate desktop + phone: 4 real screenshots, no reference solution');
} finally { await browser.close(); }
