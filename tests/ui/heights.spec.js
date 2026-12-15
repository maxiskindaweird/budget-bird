// Every page measures 500–1,350px tall at 390px wide, with sample data and empty.
// Home doesn't scroll at 390×844 with the sample data (nor with four figures, two in bold).
// "Content" is the laid-out document (header + page + tab bar space); "page" is the
// full scrollable page, which can't be shorter than the 844px screen.
import { test, expect } from '@playwright/test';
import { boot, settle, stateFor } from './boot.js';

const PAGES = ['home', 'activity', 'budgets', 'goals', 'settings', 'owed'];
const VIEWS = ['Month', 'Trends', 'Habits'];

async function measure(page) {
  await settle(page, 300);
  return page.evaluate(() => ({ content: Math.round(document.body.getBoundingClientRect().height), page: document.documentElement.scrollHeight }));
}

for (const data of ['sample', 'empty']) {
  test(`page heights at 390px, ${data} data`, async ({ page }, info) => {
    const out = {};
    for (const route of PAGES) {
      await boot(page, { data, route });
      out[route] = await measure(page);
    }
    await boot(page, { data, route: 'insights' });
    for (const v of VIEWS) {
      await page.getByRole('button', { name: v, exact: true }).click();
      out[`insights/${v.toLowerCase()}`] = await measure(page);
    }
    console.log(`${info.project.name} ${data}:`, JSON.stringify(out));
    for (const [name, m] of Object.entries(out)) {
      expect.soft(m.page, `${name} page height`).toBeGreaterThanOrEqual(500);
      expect.soft(m.page, `${name} page height`).toBeLessThanOrEqual(1350);
      // Money owed with nobody owing anything is only the bird (Max, 2026-12-15), and the sample owes nobody.
      if (data === 'sample' && name !== 'owed') expect.soft(m.content, `${name} content height`).toBeGreaterThanOrEqual(500);
    }
  });
}

const homeHeight = async (page) => {
  await settle(page, 300);
  return page.evaluate(() => document.documentElement.scrollHeight);
};

test('Home fits one 390×844 screen with the sample data', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  expect(await homeHeight(page)).toBeLessThanOrEqual(844);
});

test('Home still fits one 390×844 screen with four figures, two of them needing action', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = stateFor();
  s.bills.push({ id: 'b3', name: 'Gym', amount: 5000, categoryId: 'fun', start: '2026-12-12', every: { unit: 'month', n: 1 }, skipped: [] });
  s.budgets = s.budgets.map((b) => (b.categoryId === 'food' ? { ...b, limit: 70000 } : b));
  s.owed = [{ id: 'o1', dir: 'in', person: 'Amy', amount: 12000, date: '2026-12-09', createdAt: 1 }];
  await boot(page, { state: s });
  await expect(page.locator('.glance')).toHaveCount(4);
  await expect(page.locator('.glance.urgent')).toHaveCount(2);
  await expect(page.locator('section[data-page=home] .bar-row')).toHaveCount(2);
  expect(await homeHeight(page)).toBeLessThanOrEqual(844);
});
