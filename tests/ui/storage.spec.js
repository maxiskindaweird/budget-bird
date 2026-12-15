// Data safety: Reset, damaged saves, backup export/import, CSV, the Home Screen banner.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { boot, saved, settle, stateFor, KEY, openSettings } from './boot.js';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

// Downloads instead of the share sheet, so tests can read the file.
const noShare = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });

test('Reset removes only budgetbird.* keys, after a confirmation, and the app writes no other keys', async ({ page }) => {
  await boot(page, {
    route: 'settings',
    extra: { 'budgetbird.other': 'x', 'other-site.state': 'keep', budgetbirdish: 'keep', 'balance.state.v1': 'keep', 'budgetbird.state.v1.damaged': 'old' },
  });
  await page.getByRole('button', { name: 'Reset all data' }).click();
  await expect(page.getByRole('heading', { name: 'Reset all data?' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('budgetbird.other'))).toBe('x');
  await page.locator('dialog').getByRole('button', { name: 'Reset all data' }).click();
  await settle(page);
  const keys = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  expect(keys['other-site.state']).toBe('keep');
  expect(keys.budgetbirdish).toBe('keep');
  expect(keys['balance.state.v1']).toBe('keep');
  expect(keys['budgetbird.other']).toBeUndefined();
  expect(keys['budgetbird.state.v1.damaged']).toBeUndefined();
  const s = JSON.parse(keys[KEY]);
  expect(s.entries).toHaveLength(0);
  const mine = Object.keys(keys).filter((k) => !['other-site.state', 'budgetbirdish', 'balance.state.v1'].includes(k));
  for (const k of mine) expect(k.startsWith('budgetbird.')).toBe(true);
  // A fresh start guesses the currency from the browser's region: en-US here.
  expect(s.settings.currency).toBe('USD');
  await expect(page.locator('.hero-figure')).toHaveText('$0.00');
});

test('a damaged save is copied aside, never overwritten, and the app waits for a choice', async ({ page }) => {
  const junk = '{"version":1,"entries":[oops';
  await boot(page, { raw: junk, extra: { 'budgetbird.state.v1.damaged': 'an older copy' } });
  await expect(page.getByRole('heading', { name: 'Your save couldn’t be read' })).toBeVisible();
  let keys = await page.evaluate(() => ({ main: localStorage.getItem('budgetbird.state.v1'), d1: localStorage.getItem('budgetbird.state.v1.damaged'), d2: localStorage.getItem('budgetbird.state.v1.damaged.2') }));
  expect(keys).toEqual({ main: junk, d1: 'an older copy', d2: junk });
  await page.reload();
  keys = await page.evaluate(() => ({ main: localStorage.getItem('budgetbird.state.v1'), d1: localStorage.getItem('budgetbird.state.v1.damaged'), d2: localStorage.getItem('budgetbird.state.v1.damaged.2'), d3: localStorage.getItem('budgetbird.state.v1.damaged.3') }));
  expect(keys).toEqual({ main: junk, d1: 'an older copy', d2: junk, d3: null });
  await page.getByRole('button', { name: 'Start fresh' }).click();
  await expect(page.locator('.hero-figure')).toHaveText('$0.00');
  expect(await page.evaluate(() => localStorage.getItem('budgetbird.state.v1.damaged.2'))).toBe(junk);
});

test('backup round-trip: export, reset, import loses nothing', async ({ page }) => {
  await noShare(page);
  await boot(page, { route: 'settings' });
  const before = await saved(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up now' }).click()]);
  expect(download.suggestedFilename()).toBe('budget-bird-backup-2026-12-11.json');
  const file = await download.path();
  await settle(page);
  expect((await saved(page)).ui.lastBackupAt).not.toBeNull();
  await page.getByRole('button', { name: 'Reset all data' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Reset all data' }).click();
  await settle(page);
  // A reset starts Get started again, whose first step offers Restore a backup.
  await expect(page.locator('.setup')).toBeVisible();
  await page.locator('.setup input[type=file]').setInputFiles(file);
  await settle(page);
  await expect(page.locator('.setup')).toHaveCount(0);
  const after = await saved(page);
  expect(after.entries).toEqual(before.entries);
  expect(after.goalMoves).toEqual(before.goalMoves);
  expect(after.goals).toEqual(before.goals);
  expect(after.bills).toEqual(before.bills);
  expect(after.presets).toEqual(before.presets);
  expect(after.budgets).toEqual(before.budgets);
});

test('an import that would drop records is refused and changes nothing', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
  const older = stateFor();
  older.entries = older.entries.slice(0, 10);
  const text = JSON.stringify({ app: 'budget-bird', version: 1, exportedAt: 1, state: older });
  await page.locator('input[type=file]').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.form-error')).toContainText('This backup is missing');
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(before);
});

test('an import from Settings asks first: when, what it holds, what changes; Cancel changes nothing', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
  const newer = stateFor();
  newer.entries.push({ id: 'n1', type: 'out', name: 'Snack', amount: 1000, categoryId: 'food', date: '2026-12-11', note: '', createdAt: 9e12 });
  const text = JSON.stringify({ app: 'budget-bird', version: 1, exportedAt: new Date('2026-12-03T09:00:00').getTime(), state: newer });
  const pick = () => page.locator('input[type=file]').setInputFiles({ name: 'new.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await pick();
  const sheet = page.locator('dialog.sheet-host[open]');
  await expect(sheet.locator('.sheet-title')).toHaveText('Import this backup?');
  await expect(sheet.locator('.row', { hasText: 'Backed up' })).toHaveText('Backed up3 Dec');
  await expect(sheet.locator('.row', { hasText: 'Holds' })).toHaveText(`Holds${newer.entries.length} entries, 2 goals and 2 bills`);
  await expect(sheet.locator('.sheet-text')).toHaveText('It adds 1 entry.');
  // The main button is on the right.
  await expect(sheet.locator('.sheet-foot button')).toHaveText(['Cancel', 'Import']);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await settle(page, 600);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(before);
  await pick();
  await page.locator('dialog.sheet-host[open]').getByRole('button', { name: 'Import' }).click();
  await settle(page, 600);
  expect((await saved(page)).entries.find((e) => e.id === 'n1')).toMatchObject({ name: 'Snack', amount: 1000 });
});

test('Reset says what goes and when the last backup was; Back up first is a full button when the backup is old', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const s = stateFor();
  await page.getByRole('button', { name: 'Reset all data' }).click();
  const sheet = page.locator('dialog.sheet-host[open]');
  await expect(sheet.locator('.sheet-text')).toHaveText(`This removes ${s.entries.length} entries, 2 goals and 2 bills from this device, and every setting.`);
  await expect(sheet.locator('.row', { hasText: 'Last backup' })).toHaveText('Last backupNever');
  await expect(sheet.locator('.btn', { hasText: 'Back up first' })).toBeVisible();
  await page.keyboard.press('Escape');
  await settle(page, 600);
  // Backed up yesterday: a plain link is enough.
  s.ui.lastBackupAt = new Date('2026-12-10T09:00:00').getTime();
  await page.evaluate(([k, t]) => localStorage.setItem(k, t), [KEY, JSON.stringify(s)]);
  await page.reload();
  await page.getByRole('button', { name: 'Reset all data' }).click();
  await expect(page.locator('dialog.sheet-host[open] .row', { hasText: 'Last backup' })).toHaveText('Last backup10 Dec');
  await expect(page.locator('dialog.sheet-host[open] .text-btn', { hasText: 'Back up first' })).toBeVisible();
});

test('a file that is not a backup is refused', async ({ page }) => {
  await boot(page, { route: 'settings' });
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator('.form-error')).toHaveText('This file isn’t a Budget Bird backup.');
});

test('CSV export defuses formula characters', async ({ page }) => {
  await noShare(page);
  const s = stateFor('empty');
  s.entries = [{ id: 'e1', type: 'out', name: '=HYPERLINK("x")', amount: 1200, categoryId: 'food', date: '2026-12-10', note: '@note', createdAt: 1 }];
  await boot(page, { route: 'settings', state: s });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('budget-bird-2026-12-11.csv');
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  expect(csv).toContain(`'@note`);
  expect(csv).toContain('12.00');
});

test.describe('Home Screen banner', () => {
  test.use({ userAgent: IPHONE_UA });
  test('shows once in an iPhone browser tab and closes with one tap', async ({ page }) => {
    const s = stateFor();
    s.ui.bannerDone = false;
    await boot(page, { state: s });
    const banner = page.getByText('Add Budget Bird to your Home Screen so Safari keeps your data.');
    await expect(banner).toBeVisible();
    await page.locator('.banner').getByRole('button', { name: 'Close' }).click();
    await expect(banner).toHaveCount(0);
    expect((await saved(page)).ui.bannerDone).toBe(true);
    await page.reload();
    await expect(banner).toHaveCount(0);
  });
});

test('no banner on a desktop browser', async ({ page }) => {
  const s = stateFor();
  s.ui.bannerDone = false;
  await boot(page, { state: s });
  await expect(page.locator('.banner')).toHaveCount(0);
});

test('persistent storage is requested on launch', async ({ page }) => {
  await page.addInitScript(() => {
    window.__persistAsked = false;
    if (navigator.storage) navigator.storage.persist = () => { window.__persistAsked = true; return Promise.resolve(true); };
  });
  await boot(page);
  expect(await page.evaluate(() => window.__persistAsked)).toBe(true);
});
