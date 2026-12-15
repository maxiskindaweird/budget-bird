// The polish pass after the 2026-12-14 critique: drafts, Undo everywhere a change is made,
// footers with the main action on the right, and the toast that waits while it is in use.
import { test, expect } from '@playwright/test';
import { boot, saved, settle, stateFor, openSpend } from './boot.js';

const sheet = (page) => page.locator('dialog.sheet-host[open]');
const foot = (page) => sheet(page).locator('.sheet-foot');

test('a half-typed entry waits when the sheet is swept away; Cancel throws it out', async ({ page }) => {
  await boot(page);
  await openSpend(page);
  await sheet(page).locator('.amount-field input').fill('42.50');
  await sheet(page).getByLabel('Name').fill('Taxi');
  await page.keyboard.press('Escape');
  await settle(page, 600);
  await openSpend(page);
  await expect(sheet(page).locator('.amount-field input')).toHaveValue('42.50');
  await expect(sheet(page).getByLabel('Name')).toHaveValue('Taxi');
  // Income has its own draft: this one stays with Spend.
  await foot(page).getByRole('button', { name: 'Cancel' }).click();
  await settle(page, 600);
  await openSpend(page);
  await expect(sheet(page).locator('.amount-field input')).toHaveValue('');
  await expect(sheet(page).getByLabel('Name')).toHaveValue('');
});

test('a new entry from the form can be undone, as a quick spend can', async ({ page }) => {
  await boot(page);
  const before = (await saved(page)).entries.length;
  await openSpend(page);
  await sheet(page).locator('.amount-field input').fill('12');
  await sheet(page).getByLabel('Name').fill('Bun');
  await foot(page).getByRole('button', { name: 'Add' }).click();
  await settle(page, 1200);
  expect((await saved(page)).entries).toHaveLength(before + 1);
  const toast = page.locator('.toast', { hasText: 'Bun' });
  await expect(toast).toContainText('Bun, −HK$12.00');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await settle(page, 600);
  expect((await saved(page)).entries).toHaveLength(before);
});

test('Remove limit can be undone, and puts back the same amount', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  await page.locator('button.bar-row', { hasText: 'Food' }).click();
  await settle(page, 600);
  await sheet(page).getByRole('button', { name: 'Remove limit' }).click();
  await settle(page, 600);
  expect((await saved(page)).budgets.find((b) => b.categoryId === 'food')).toBeUndefined();
  await page.locator('.toast', { hasText: 'Removed the Food limit.' }).getByRole('button', { name: 'Undo' }).click();
  await settle(page, 600);
  expect((await saved(page)).budgets.find((b) => b.categoryId === 'food')).toEqual({ categoryId: 'food', limit: 120000 });
});

test('goal and bill sheets: Close on the left, the main action on the right, the rest as links', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  await settle(page, 600);
  await expect(foot(page).getByRole('button')).toHaveText(['Close', 'Put money in']);
  await expect(sheet(page).locator('.sheet-links button')).toHaveText(['Take money out', 'Edit goal', 'Delete goal']);
  await foot(page).getByRole('button', { name: 'Close' }).click();
  await settle(page, 600);
  await page.getByRole('link', { name: 'Budgets' }).click();
  await page.locator('section[data-page=budgets] button.row', { hasText: 'Phone plan' }).click();
  await settle(page, 600);
  await expect(foot(page).getByRole('button')).toHaveText(['Close', 'Mark as paid']);
  await expect(sheet(page).locator('.sheet-links button')).toHaveText(['Skip this one', 'Edit bill', 'Delete bill']);
});

test('deleting a goal says its money is back in Available to spend', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  await settle(page, 600);
  await sheet(page).getByRole('button', { name: 'Delete goal' }).click();
  await expect(page.locator('.toast', { hasText: 'Deleted New headphones.' })).toContainText('HK$300.00 is back in Available to spend.');
});

test('an Undo toast waits while the keyboard is on it', async ({ page }) => {
  await boot(page);
  await page.clock.install({ time: new Date('2026-12-11T10:00:00') });
  await page.reload();
  await openSpend(page);
  await sheet(page).locator('.amount-field input').fill('5');
  await foot(page).getByRole('button', { name: 'Add' }).click();
  const undo = page.locator('.toast').getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  await undo.focus();
  await page.clock.runFor(10000);
  await expect(undo).toBeVisible();
  await undo.blur();
  await page.clock.runFor(10000);
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('Activity totals follow the search and the filter', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const summary = page.locator('section[data-page=activity] .summary');
  await expect(summary.locator('.summary-label')).toHaveText('1 to 31 Dec');
  await page.locator('#dock .search-input').fill('MTR');
  await settle(page, 400);
  await expect(summary.locator('.summary-label')).toHaveText('1 to 31 Dec · matching');
  const mtr = stateFor().entries.filter((e) => e.name === 'MTR' && e.date >= '2026-12-01').reduce((a, e) => a + e.amount, 0);
  await expect(summary.locator('.row', { hasText: 'Money out' })).toContainText((mtr / 100).toFixed(2));
  await expect(summary.locator('.row', { hasText: 'Money in' })).toContainText('HK$0.00');
});

test('a balance too wide for Home drops its cents, then draws smaller, and never clips', async ({ page }) => {
  const s = stateFor();
  s.entries.push({ id: 'big', type: 'in', name: 'Big', amount: 99999999999, categoryId: 'allowance', date: '2026-12-01', note: '', createdAt: 5 });
  await boot(page, { state: s });
  await settle(page, 900);
  const r = await page.evaluate(() => {
    const v = document.querySelector('.hero-value');
    const box = v.getBoundingClientRect();
    return { text: v.textContent, right: box.right, width: innerWidth, scroll: document.documentElement.scrollWidth, label: v.closest('button').getAttribute('aria-label') };
  });
  expect(r.text).toBe('HK$1,000,002,594');
  expect(r.right).toBeLessThanOrEqual(r.width - 20);
  expect(r.scroll).toBe(r.width);
  // Screen readers still hear the exact figure.
  expect(r.label).toContain('HK$1,000,002,593.59');
});

test('a Get started replay can be left: Close on Welcome, Escape on a later step', async ({ page }) => {
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Get started' }).click();
  const s = page.locator('.setup');
  await expect(s.locator('.setup-buttons button')).toHaveText(['Close', 'Start']);
  await s.getByRole('button', { name: 'Close' }).click();
  await expect(s).toHaveCount(0);
  await page.getByRole('button', { name: 'Get started' }).click();
  await s.getByRole('button', { name: 'Start' }).click();
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  await expect(page.locator('#page-title')).toHaveText('Settings');
});

/* Subtext only when needed (Max, 2026-12-15): a warning, why an action is missing, or the
   result of what was typed. Nothing that only explains. */
const notes = (scope) => scope.locator('.form-note:visible, .field-note:visible');

test('Get started has no notes', async ({ page }) => {
  await boot(page, { data: 'none' });
  const s = page.locator('.setup');
  await s.getByRole('button', { name: 'Start' }).click();
  const seen = {};
  // Currency, balance, month start, quick spends, limits, look and feel.
  for (let step = 0; step < 6; step++) {
    seen[await s.locator('.bubble-text').textContent()] = await notes(s.locator('.setup-body')).allTextContents();
    await s.getByRole('button', { name: 'Skip' }).click();
  }
  expect(Object.keys(seen)).toHaveLength(6);
  // Look and feel keeps Face ID's warning, as Settings does; nothing else has a note.
  for (const [say, texts] of Object.entries(seen)) expect(texts, say).toEqual(say === 'Make me yours.' ? ['Your data isn’t encrypted. It only stops others using it.'] : []);
});

test('the quick spends step speaks only when a seventh is turned on', async ({ page }) => {
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Get started' }).click();
  const s = page.locator('.setup');
  await s.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 3; i++) await s.getByRole('button', { name: 'Skip' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('What do you buy most?');
  const status = s.getByRole('status');
  await expect(status).toHaveText('');
  // The sample has three; three more make six.
  for (const name of ['Lunch', 'Coffee', 'Bus fare']) await s.getByLabel(`Use ${name}`).check();
  await expect(status).toHaveText('');
  await s.getByLabel('Use Snacks').click();
  await expect(status).toHaveText('6 is the most.');
  await expect(s.getByLabel('Use Snacks')).not.toBeChecked();
});

test('the notes left are warnings, a reason or a result', async ({ page }) => {
  await boot(page, { route: 'settings' });
  expect(await notes(page.locator('.page')).allTextContents()).toEqual([
    'Your data isn’t encrypted. It only stops others using it.',
    'Bills overdue or due soon. It can be a day out of date.',
  ]);
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await expect(sheet(page)).toBeVisible();
  expect(await notes(sheet(page)).allTextContents()).toEqual([]);
  await page.keyboard.press('Escape');
  await settle(page);
  await page.getByRole('link', { name: 'Home' }).click();
  await page.getByRole('button', { name: /^Total .*Fix my balance$/ }).click();
  await expect(sheet(page)).toBeVisible();
  expect(await notes(sheet(page)).allTextContents()).toEqual([]);
});
