import { test, expect } from './fixtures';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
const pack = JSON.parse(readFileSync('content/server/forest-of-patience-climbing-stairs.json', 'utf8'));

// Old Bramblehorn (LeetCode 70) has no opening scenes since Eric's 2026-10-29 decision: it shows LeetCode's statement
// word for word instead (test below; tests/e2e/story-intro.spec.ts covers the rest of that screen).
for (const quest of ['patience-pip-nests', 'patience-ulla-moths', 'patience-mallow-thorns']) {
  test(`${quest}: opening scenes can be revisited and paused`, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await expect(page.getByTestId('session-loading')).toHaveCount(0);
    await page.getByLabel('User name').fill(`Scenes${Date.now()}`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Signed in as').first()).toBeVisible();
    for (const q of pack.quests) {
      if (q.id === quest) break;
      const response = await page.request.post('/api/run', { data: { source: q.solution.code, packSlug: pack.slug, challengeId: q.id, mode: 'submit' } });
      expect((await response.json()).passed).toBe(true);
    }
    await page.goto(`/?quest=${quest}`);
    const strip = page.getByTestId('story-strip');
    await expect(strip).toBeVisible();
    await strip.getByRole('button', { name: '⏸ Pause', exact: true }).click();
    await expect(strip.getByRole('button', { name: '◀ Back', exact: true })).toBeDisabled();
    const first = await strip.getByTestId('story-caption').textContent();
    await strip.getByRole('button', { name: 'Next ▶', exact: true }).click();
    await expect(strip).toHaveAttribute('data-beat', '1');
    await expect(strip.getByRole('button', { name: '▶ Play', exact: true })).toBeVisible();
    await page.waitForTimeout(3200);
    await expect(strip).toHaveAttribute('data-beat', '1');
    await strip.getByRole('button', { name: '◀ Back', exact: true }).click();
    await expect(strip.getByTestId('story-caption')).toHaveText(first!);
    await strip.getByRole('button', { name: '▶ Play', exact: true }).click();
    await expect(strip).not.toHaveAttribute('data-beat', '0', { timeout: 8000 });
    await strip.getByRole('button', { name: '⏸ Pause', exact: true }).click();
    while (await strip.getByRole('button', { name: 'Next ▶', exact: true }).count()) {
      await strip.getByRole('button', { name: 'Next ▶', exact: true }).click();
    }
    await strip.getByRole('button', { name: '▶ Play', exact: true }).click();
    await expect(strip.getByRole('button', { name: '▶ Play', exact: true })).toBeVisible({ timeout: 10000 });
    await expect(strip.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
    await strip.getByRole('button', { name: '◀ Back', exact: true }).click();
    await strip.getByRole('button', { name: 'Next ▶', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('[data-testid="story-strip"]').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
    if (quest === 'patience-pip-nests') await page.screenshot({ path: `docs/evidence/forest-story-controls/pip-${test.info().project.name}.png` });
    await strip.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(strip).toHaveCount(0);
    await expect(page.getByTestId('open-worked-example')).toBeVisible();
  });
}

test('boss-old-bramblehorn: no opening scenes; LeetCode 70 word for word, the playground replaces the worked example', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await expect(page.getByTestId('session-loading')).toHaveCount(0);
  await page.getByLabel('User name').fill(`Scenes${Date.now()}`);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Signed in as').first()).toBeVisible();
  for (const q of pack.quests) {
    const response = await page.request.post('/api/run', { data: { source: q.solution.code, packSlug: pack.slug, challengeId: q.id, mode: 'submit' } });
    expect((await response.json()).passed).toBe(true);
  }
  await page.goto('/?quest=boss-old-bramblehorn');
  await expect(page.getByTestId('combat-log').getByTestId('lc-statement')).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('story-strip')).toHaveCount(0);
  await expect(page.getByTestId('open-worked-example')).toHaveCount(0);
  await expect(page.getByTestId('combat-log').getByTestId('log-playground').getByTestId('playground')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('reduced motion keeps Forest scenes still and keyboard navigation works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?quest=patience-pip-nests');
  const strip = page.getByTestId('story-strip');
  await expect(strip).toHaveAttribute('data-beat', '0');
  const next = strip.getByRole('button', { name: 'Next ▶', exact: true });
  await next.focus(); await next.press('Enter');
  await expect(strip).toHaveAttribute('data-beat', '1');
  await strip.getByRole('button', { name: '◀ Back', exact: true }).press('Enter');
  await expect(strip).toHaveAttribute('data-beat', '0');
  await strip.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(strip).toHaveCount(0);
});
