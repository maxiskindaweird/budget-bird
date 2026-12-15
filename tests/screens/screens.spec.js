// Screenshots of every page (and the main sheets, and Get started) for review, saved to
// .impeccable/screenshots/. Plus Home and Activity in other currencies and number styles.
// Run: npm run screens        (all 3 themes × 390×844 and 1280×800)
//      THEMES=budget-bird OUT=checkpoint-2 npm run screens
import { test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { boot, settle, stateFor } from '../ui/boot.js';
import { reviewState } from '../fixtures/review.js';

const THEMES = (process.env.THEMES || 'budget-bird,apple-dark,harbour-night').split(',');
const SIZES = (process.env.SIZES || '390x844,1280x800').split(',').map((s) => s.split('x').map(Number));
const OUT = new URL(`../../.impeccable/screenshots/${process.env.OUT || 'all'}/`, import.meta.url).pathname;

const PAGES = [
  ['home', 'home'],
  ['activity', 'activity'],
  ['budgets', 'budgets'],
  ['goals', 'goals'],
  ['insights-month', 'insights'],
  ['insights-trends', 'insights', (p) => p.getByRole('button', { name: 'Trends', exact: true }).click()],
  ['insights-due', 'insights', (p) => p.getByRole('button', { name: 'Due', exact: true }).click()],
  ['insights-habits', 'insights', (p) => p.getByRole('button', { name: 'Habits', exact: true }).click()],
  ['settings', 'settings'],
];
const SHEETS = [
  ['sheet-add', 'home', (p) => p.getByRole('button', { name: 'Spend', exact: true }).click()],
  ['sheet-edit-entry', 'activity', (p) => p.locator('.feed .row').first().click()],
  ['sheet-goal', 'goals', (p) => p.locator('.row', { hasText: 'Emergency fund' }).click()],
  ['sheet-bill', 'budgets', (p) => p.locator('section[data-page=budgets] button.row', { hasText: 'Phone plan' }).click()],
  ['sheet-new-bill', 'budgets', (p) => p.getByRole('button', { name: 'New bill' }).click()],
  ['menu-set-limit', 'budgets', async (p) => { await p.getByRole('button', { name: 'Set a limit', exact: true }).scrollIntoViewIfNeeded(); await p.getByRole('button', { name: 'Set a limit', exact: true }).click(); }],
  ['sheet-limit', 'budgets', (p) => p.locator('.bar-row', { hasText: 'Food' }).click()],
  ['sheet-reset', 'settings', (p) => p.getByRole('button', { name: 'Reset all data' }).click()],
  ['sheet-filter', 'activity', async (p) => { await p.locator('#dock').getByRole('button', { name: /^Filter/ }).click(); await p.locator('dialog[open] .sheet').getByRole('button', { name: 'Spending', exact: true }).click(); }],
  ['sheet-quick-spends', 'settings', (p) => p.getByRole('button', { name: 'Edit quick spends' }).click()],
];

/** Get started, replayed from Settings over the sample data (so it shows in each theme). */
const SETUP = ['welcome', 'currency', 'balance', 'month', 'quick-spends', 'budgets', 'look', 'tour'];
/** Other currencies, each in the number style of a phone from there. */
const WORLD = [
  ['en-US', 'USD'],
  ['de-DE', 'EUR'],
  ['ja-JP', 'JPY'],
];
/** Wait until nothing moves (Get started's bubble types for up to 3 seconds). */
const still = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 10000 });

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

for (const theme of THEMES) {
  for (const [w, hgt] of SIZES) {
    const size = `${w}x${hgt}`;
    for (const data of ['sample', 'empty']) {
      for (const [name, route, step] of PAGES) {
        if (data === 'empty' && name.startsWith('insights-') && name !== 'insights-month') continue;
        test(`${theme} ${size} ${data} ${name}`, async ({ page }) => {
          await page.setViewportSize({ width: w, height: hgt });
          await boot(page, { data, theme, route });
          if (step) await step(page);
          await settle(page);
          const file = `${OUT}${theme}-${size}-${name}${data === 'empty' ? '-empty' : ''}`;
          await page.screenshot({ path: `${file}.png` });
          if (w < 900) {
            const full = await page.evaluate(() => document.documentElement.scrollHeight);
            if (full > hgt) {
              await page.setViewportSize({ width: w, height: full });
              await settle(page, 200);
              await page.screenshot({ path: `${file}-full.png` });
            }
          }
        });
      }
    }
    if (w < 900) {
      test(`${theme} ${size} get started`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: hgt });
        await boot(page, { theme, route: 'settings' });
        await page.getByRole('button', { name: 'Get started' }).click();
        for (const [i, name] of SETUP.entries()) {
          if (i) await page.locator('.setup').getByRole('button', { name: i === 1 ? 'Start' : 'Next', exact: true }).click();
          await still(page);
          await settle(page, 200);
          await page.screenshot({ path: `${OUT}${theme}-${size}-setup-${i + 1}-${name}.png` });
        }
      });
    }
    for (const [name, route, step] of SHEETS) {
      test(`${theme} ${size} ${name}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: hgt });
        await boot(page, { theme, route });
        await step(page);
        await settle(page);
        await page.screenshot({ path: `${OUT}${theme}-${size}-${name}.png` });
      });
    }
    // The monthly review, played through to the bird's word: a month with two limits gone over,
    // and one where every limit held. Then the list of past reviews from Insights.
    for (const over of [true, false]) {
      test(`${theme} ${size} review-${over ? 'over' : 'held'}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: hgt });
        await boot(page, { state: reviewState({ over, theme }), review: true });
        await page.locator('.review-bubble').waitFor();
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.review-bubble')).opacity === '1', null, { timeout: 10000 });
        await still(page);
        await settle(page, 300);
        await page.screenshot({ path: `${OUT}${theme}-${size}-review-${over ? 'over' : 'held'}.png` });
      });
    }
    test(`${theme} ${size} sheet-monthly-reviews`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: hgt });
      await boot(page, { state: reviewState({ theme }), route: 'insights' });
      await page.locator('section[data-page=insights]').getByRole('button', { name: 'Monthly reviews' }).click();
      await settle(page);
      await page.screenshot({ path: `${OUT}${theme}-${size}-sheet-monthly-reviews.png` });
    });
  }
}

for (const [locale, currency] of WORLD) {
  test.describe(`${currency} in ${locale}`, () => {
    test.use({ locale });
    for (const route of ['home', 'activity']) {
      test(`${locale} ${currency} ${route}`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const state = stateFor('sample', 'budget-bird');
        state.settings = { ...state.settings, currency };
        await boot(page, { state, route });
        await settle(page);
        await page.screenshot({ path: `${OUT}world-${locale}-${currency}-${route}.png` });
      });
    }
    test(`${locale} ${currency} get started currency step`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await boot(page, { data: 'none' });
      await page.locator('.setup').getByRole('button', { name: 'Start', exact: true }).click();
      await still(page);
      await settle(page, 200);
      await page.screenshot({ path: `${OUT}world-${locale}-${currency}-setup-currency.png` });
    });
  });
}
