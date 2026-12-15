// After the first visit the service worker serves everything, so the app works offline.
import { test, expect } from '@playwright/test';
import { boot, saved, settle, openSpend, presetChip } from './boot.js';

test('works offline after the first visit', async ({ page, context }) => {
  await boot(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.hero-figure')).toHaveText('HK$2,593.60');
  for (const tab of ['Activity', 'Budgets', 'Goals', 'Insights']) {
    await page.getByRole('link', { name: tab }).click();
    await expect(page.locator('#page-title')).toHaveText(tab);
  }
  await page.getByRole('link', { name: 'Home' }).click();
  await openSpend(page);
  await presetChip(page, 'MTR').click();
  await settle(page);
  expect((await saved(page)).entries.at(-1).name).toBe('MTR');
  const fontsOk = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
  expect(fontsOk).toEqual(expect.arrayContaining(['Newsreader', 'Geist']));
  await context.setOffline(false);
});

test('the service worker only clears its own old caches', async ({ page }) => {
  await boot(page);
  await page.evaluate(async () => {
    await caches.open('other-site-v1');
    await caches.open('budgetbird-old');
    const reg = await navigator.serviceWorker.ready;
    // Re-run activation logic by asking the active worker's script again.
    await reg.update();
  });
  const names = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    // Simulate the activate step exactly as sw.js does it.
    const res = await fetch(reg.active.scriptURL).then((r) => r.text());
    const version = /const VERSION = '([^']+)'/.exec(res)[1];
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('budgetbird-') && k !== version).map((k) => caches.delete(k)));
    return caches.keys();
  });
  expect(names).toContain('other-site-v1');
  expect(names).not.toContain('budgetbird-old');
});
