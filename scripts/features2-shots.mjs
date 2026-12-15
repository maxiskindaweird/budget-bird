// Checkpoint for FEATURES-2.md §13: screenshots at 390×844 in the Budget Bird theme of all 9
// Get started steps, the lock screen, Home with amounts hidden, the Owed page, Activity search,
// the This month meter, the Fix my balance sheet, the backup reminder row, and Settings with
// Back up now and Icon badge; then one overview sheet of them all.
// Needs the test server:   npm run serve   (in another terminal), then   node scripts/features2-shots.mjs
// Get started runs as Safari on iPhone (so its Install step shows) with nothing saved.
// Output: .impeccable/screenshots/checkpoint-features2/
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { sampleState } from '../tests/fixtures/sample.js';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-features2/', import.meta.url).pathname;
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const shots = [];

async function open(state, route = 'home', { ua } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, userAgent: ua });
  await ctx.addInitScript((text) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (text !== null) localStorage.setItem('budgetbird.state.v1', text);
  }, state === null ? null : JSON.stringify(state));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-11T10:00:00'));
  await page.goto(`${BASE}/budget-bird/#${route}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  return page;
}
async function shot(page, name, label, { full = false } = {}) {
  // Wait for every motion to finish (in Get started, the bubble typing its words).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const path = `${OUT}${name}.png`;
  if (full) {
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 390, height: h });
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path });
  if (full) await page.setViewportSize({ width: 390, height: 844 });
  shots.push({ name, label });
}

function sample() {
  const s = sampleState('2026-12-11');
  s.ui.bannerDone = true;
  return s;
}
/** The sample data with a dim sum split four ways and HK$45.20 owed to Mum. */
function withOwed() {
  const s = sample();
  s.entries.push({ id: 'x1', type: 'out', name: 'Dim sum', amount: 30000, categoryId: 'food', date: '2026-12-10', note: '', createdAt: 1_790_000_000_000, share: 7500 });
  s.entries.push({ id: 'x2', type: 'out', name: 'Taxi home', amount: 12000, categoryId: 'transport', date: '2026-12-06', note: '', createdAt: 1_790_000_000_001, share: 6000 });
  s.owed = [
    { id: 'o1', dir: 'in', person: '', amount: 22500, date: '2026-12-10', entryId: 'x1', note: '', createdAt: 1_790_000_000_000 },
    { id: 'o3', dir: 'in', person: 'Ben', amount: 6000, date: '2026-12-06', entryId: 'x2', note: '', createdAt: 1_790_000_000_001 },
    { id: 'o2', dir: 'out', person: 'Mum', amount: 4520, categoryId: 'food', date: '2026-12-09', note: '', createdAt: 1_790_000_000_002 },
  ];
  return s;
}

/* Get started, all 9 steps. */
{
  const page = await open(null, 'home', { ua: IPHONE_SAFARI });
  const s = page.locator('.setup');
  const next = (name = 'Next') => s.getByRole('button', { name, exact: true }).click();
  await shot(page, 'setup-1-welcome', '1 Welcome');
  await next('Start');
  await shot(page, 'setup-2-install', '2 Install');
  await next();
  await s.getByLabel('Currency').selectOption('HKD');
  await shot(page, 'setup-3-currency', '3 Currency');
  await next();
  await shot(page, 'setup-4-balance', '4 Starting balance');
  await s.getByLabel('Money you have now').fill('520');
  await next();
  await shot(page, 'setup-5-month', '5 Month start');
  await next();
  await shot(page, 'setup-6-quick-spends', '6 Quick spends');
  await s.getByLabel('Lunch amount').fill('48');
  await s.getByLabel('Bus fare amount').fill('13');
  await next();
  await shot(page, 'setup-7-budgets', '7 Budgets');
  await next();
  await shot(page, 'setup-8-look', '8 Look and feel');
  await next();
  await shot(page, 'setup-9-tour', '9 Quick tour (1 of 4)');
  for (let i = 0; i < 3; i++) await next();
  await shot(page, 'setup-9-tour-4', '9 Quick tour (4 of 4)');
  await page.context().close();
}

/* The lock screen. */
{
  const s = sample();
  s.settings.lock = { id: 'AQIDBAUGBwg', key: 'AAAA' };
  const page = await open(s);
  await shot(page, 'lock', 'Lock screen');
  await page.context().close();
}

/* Home with amounts hidden. */
{
  const s = withOwed();
  s.settings.hideAmounts = true;
  const page = await open(s);
  await shot(page, 'home-hidden', 'Home, amounts hidden');
  await page.context().close();
}

/* Home (the meter, the backup reminder, owed to you), the Owed page, Fix my balance, Budgets. */
{
  const page = await open(withOwed());
  await shot(page, 'home', 'Home: meter, backup reminder, owed to you');
  await page.getByRole('button', { name: /^Total .*Fix my balance$/ }).click();
  await shot(page, 'sheet-fix-balance', 'Fix my balance');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.locator('section[data-page=home] .owed-link button.row').click();
  await shot(page, 'owed', 'Money owed');
  await page.locator('section[data-page=owed] button.row', { hasText: 'Dim sum' }).click();
  await shot(page, 'sheet-owed-repay', 'Owed: pay back all or part');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.locator('nav.tabs').getByRole('link', { name: 'Budgets' }).click();
  await shot(page, 'budgets', 'Budgets: the meter on top');
  await page.locator('nav.tabs').getByRole('link', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('dialog[open] .amount-field input').fill('300');
  await page.locator('dialog[open]').getByLabel('Name').fill('Dim sum');
  await page.locator('dialog[open]').getByLabel('Split with others').check();
  await page.locator('dialog[open]').getByRole('button', { name: 'One more person' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'One more person' }).click();
  await page.locator('dialog[open] .sheet-body').evaluate((b) => b.scrollTo(0, b.scrollHeight));
  await shot(page, 'sheet-spend-split', 'Spend: split four ways');
  await page.context().close();
}

/* Activity search. */
{
  const page = await open(sample(), 'activity');
  await page.getByRole('searchbox', { name: 'Search activity' }).fill('bubble');
  await page.locator('section[data-page=activity] .feed').evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'activity-search', 'Activity: search “bubble”');
  await page.context().close();
}

/* Settings: Back up now and Icon badge; Categories. */
{
  const page = await open(sample(), 'settings');
  await shot(page, 'settings', 'Settings (top)');
  await shot(page, 'settings-full', 'Settings (whole page)', { full: true });
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await shot(page, 'sheet-categories', 'Categories');
  await page.context().close();
}

/* One overview of them all. */
const cells = shots
  .filter((s) => s.name !== 'settings-full')
  .map((s) => `<figure><img src="${s.name}.png"><figcaption>${s.label}</figcaption></figure>`)
  .join('');
await writeFile(
  `${OUT}overview.html`,
  `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:24px;background:#c9d6e0;font:600 15px system-ui}div{display:grid;grid-template-columns:repeat(6,195px);gap:20px}figure{margin:0}img{width:195px;border-radius:10px;box-shadow:0 1px 3px #0003}figcaption{margin-top:6px}</style><div>${cells}</div>`,
);
const page = await (await browser.newContext({ viewport: { width: 1340, height: 800 }, deviceScaleFactor: 2 })).newPage();
await page.goto(`file://${OUT}overview.html`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}overview.png`, fullPage: true });
await browser.close();
console.log(`${shots.length} screenshots in ${OUT}`);
