import { test, expect } from '@playwright/test';
import { boot, saved, settle, stateFor, openSettings, doneSettings, openSpend, presetChip } from './boot.js';

const hero = (page) => page.locator('.hero-figure');

test('adding spending counts Available down and the row is first in Activity', async ({ page }) => {
  await boot(page);
  await expect(hero(page)).toHaveText('HK$2,593.60');
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await expect(page.locator('.amount-field input')).toBeFocused();
  await page.locator('.amount-field input').fill('35.5');
  await page.getByLabel('Name').fill('Noodles');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  await expect(hero(page)).toHaveText('HK$2,558.10');
  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.locator('.feed .row').first()).toContainText('Noodles−HK$35.50');
  const s = await saved(page);
  const e = s.entries.find((x) => x.name === 'Noodles');
  expect(e).toMatchObject({ type: 'out', amount: 3550, categoryId: 'food', date: '2026-12-11' });
});

test('an empty name falls back to the category, and income counts up', async ({ page }) => {
  await boot(page, { data: 'empty' });
  await page.getByRole('button', { name: 'Income', exact: true }).click();
  await page.locator('.amount-field input').fill('600');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  await expect(hero(page)).toHaveText('HK$600.00');
  expect((await saved(page)).entries[0]).toMatchObject({ type: 'in', name: 'Allowance', amount: 60000 });
});

test('a missing amount is refused inline', async ({ page }) => {
  await boot(page, { data: 'empty' });
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter an amount.');
  expect((await saved(page)).entries).toHaveLength(0);
});

test('a quick spend chip in the Spend sheet logs one entry for today, closes the sheet, and Undo removes it', async ({ page }) => {
  await boot(page);
  const before = (await saved(page)).entries.length;
  await openSpend(page);
  await presetChip(page, 'MTR').click();
  await settle(page);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const after = (await saved(page)).entries;
  expect(after).toHaveLength(before + 1);
  expect(after.at(-1)).toMatchObject({ name: 'MTR', type: 'out', amount: 1250, categoryId: 'transport', date: '2026-12-11' });
  await expect(hero(page)).toHaveText('HK$2,581.10');
  await page.getByRole('button', { name: 'Undo' }).click();
  await settle(page);
  expect((await saved(page)).entries).toHaveLength(before);
  await expect(hero(page)).toHaveText('HK$2,593.60');
});

test('"Add to quick spends" makes a chip in the Spend sheet', async ({ page }) => {
  await boot(page, { data: 'empty' });
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('.amount-field input').fill('9');
  await page.getByLabel('Name').fill('Egg tart');
  await page.getByText('Add to quick spends').click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  expect((await saved(page)).presets).toMatchObject([{ name: 'Egg tart', type: 'out', amount: 900 }]);
  await openSpend(page);
  await expect(presetChip(page, 'Egg tart')).toBeVisible();
});

test('edit and delete an entry from Activity, with Undo', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await page.locator('.feed .row').first().click();
  await expect(page.getByRole('heading', { name: 'Edit entry' })).toBeVisible();
  await page.locator('.amount-field input').fill('30');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await settle(page);
  await expect(page.locator('.feed .row').first()).toContainText('−HK$30.00');
  await page.locator('.feed .row').first().click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await settle(page);
  await expect(page.locator('.feed .row').first()).not.toContainText('−HK$30.00');
  await page.getByRole('button', { name: 'Undo' }).click();
  await settle(page);
  await expect(page.locator('.feed .row').first()).toContainText('−HK$30.00');
});

test('Activity filters in the Filter sheet, shows the count, and collapses behind Show all', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await expect(page.getByRole('button', { name: /^Show all \(\d+\)$/ })).toBeVisible();
  const filter = page.locator('#dock').getByRole('button', { name: /^Filter/ });
  await expect(filter).toHaveAccessibleName('Filter');
  await filter.click();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Income', exact: true }).click();
  for (const fig of await page.locator('.feed .row .row-figure').allTextContents()) expect(fig.startsWith('+')).toBe(true);
  await sheet.getByRole('button', { name: 'Spending', exact: true }).click();
  // Category checkboxes: several can be ticked; the sheet isn't redrawn, so the box stays put.
  const transport = sheet.getByRole('checkbox', { name: 'Transport' });
  await transport.check();
  await expect(transport).toBeChecked();
  let names = await page.locator('.feed .row .row-name').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(['MTR', 'Minibus']).toContain(n);
  await sheet.getByRole('checkbox', { name: 'Fun' }).check();
  names = await page.locator('.feed .row .row-name').allTextContents();
  expect(names).toContain('MTR');
  expect(names.some((n) => !['MTR', 'Minibus'].includes(n))).toBe(true);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await settle(page);
  // The Filter icon has become the count.
  await expect(filter).toHaveAccessibleName('Filter (3)');
  await expect(filter.locator('.badge')).toHaveText('3');
  await filter.click();
  await settle(page, 600); // the sheet has finished sliding up
  await expect(sheet.getByRole('checkbox', { name: 'Transport' })).toBeChecked();
  await sheet.getByRole('checkbox', { name: 'Fun' }).uncheck();
  await sheet.getByRole('button', { name: 'Goals', exact: true }).click();
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  for (const fig of await page.locator('.feed .row .row-figure').allTextContents()) expect(fig).toMatch(/^HK\$/);
  await sheet.getByRole('button', { name: 'Clear' }).click();
  await expect(sheet.getByRole('button', { name: 'Clear' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await settle(page);
  await expect(filter).toHaveAccessibleName('Filter');
  await expect(filter.locator('.badge')).toHaveCount(0);
});

test('date headers read Today, Yesterday, then dates', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const heads = await page.locator('.day-head').allTextContents();
  expect(heads.slice(0, 3)).toEqual(['Today', 'Yesterday', '9 Dec']);
});

test('a budget alert fires once per budget month and goes when its spending is undone', async ({ page }) => {
  const s = stateFor();
  s.budgets = [{ categoryId: 'shopping', limit: 10000 }];
  s.settings.askOver = false; // the slide-in alert, without the bird asking first
  await boot(page, { state: s });
  const spend = async (amount) => {
    await page.getByRole('button', { name: 'Spend', exact: true }).click();
    await page.locator('.amount-field input').fill(amount);
    await page.locator('dialog[open] .menu-btn').click();
    await page.getByRole('option', { name: 'Shopping' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await settle(page, 900);
  };
  await spend('120');
  await expect(page.locator('.toast', { hasText: 'Shopping is over its limit.' })).toBeVisible();
  const shown = (await saved(page)).ui.alertsShown.filter((k) => k.includes('shopping'));
  expect(shown.sort()).toEqual(['2026-12-01|shopping|100', '2026-12-01|shopping|80', '2026-12-01|shopping|over']);
  await page.locator('.toast').evaluateAll((els) => els.forEach((e) => e.remove()));
  await spend('5');
  await expect(page.locator('.toast', { hasText: 'limit' })).toHaveCount(0);
  await page.goto('/budget-bird/#budgets');
  const row = page.locator('section[data-page=budgets] .bar-row', { hasText: 'Shopping' });
  await expect(row).toContainText('Over');
  // Undo both purchases: the alert state is worked out from the records, so "Over" goes.
  const st = await saved(page);
  st.entries = st.entries.filter((e) => e.categoryId !== 'shopping');
  await page.evaluate((t) => localStorage.setItem('budgetbird.state.v1', t), JSON.stringify(st));
  await page.reload();
  await expect(row).not.toContainText('Over');
  await expect(row).toContainText('HK$0 / 100');
  await expect(page.locator('.toast', { hasText: 'limit' })).toHaveCount(0);
});

test('Mark as paid twice logs one payment', async ({ page }) => {
  await boot(page, { route: 'insights' });
  await page.getByRole('button', { name: 'Due', exact: true }).click();
  await page.locator('button.row', { hasText: 'Phone plan' }).first().click();
  const before = (await saved(page)).entries.filter((e) => e.billId === 'b1').length;
  await page.getByRole('button', { name: 'Mark as paid' }).dblclick();
  await settle(page);
  const paid = (await saved(page)).entries.filter((e) => e.billId === 'b1');
  expect(paid).toHaveLength(before + 1);
  expect(paid.filter((e) => e.dueDate === '2026-12-15')).toHaveLength(1);
});

test('bills live in Budgets below Limits, with New bill; Insights → Due only shows them', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  const budgets = page.locator('section[data-page=budgets]');
  await expect(budgets.locator('h2.section-title')).toHaveText(['Limits', 'Bills', 'No limit']);
  await expect(budgets.locator('button.row', { hasText: 'Phone plan' })).toHaveCount(1);
  await budgets.getByRole('button', { name: 'New bill' }).click();
  await expect(page.locator('dialog.sheet-host[open]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await settle(page, 600);
  await page.getByRole('link', { name: 'Insights' }).click();
  await page.locator('#dock').getByRole('button', { name: 'Due', exact: true }).click();
  await expect(page.locator('section[data-page=insights] button.row', { hasText: 'Phone plan' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'New bill' })).toHaveCount(0);
  // With no bills, Due says where they are added.
  const s = stateFor();
  s.bills = [];
  s.entries = s.entries.filter((e) => !e.billId);
  await page.evaluate(([k, t]) => localStorage.setItem(k, t), ['budgetbird.state.v1', JSON.stringify(s)]);
  await page.reload();
  await page.locator('#dock').getByRole('button', { name: 'Due', exact: true }).click();
  await expect(page.locator('section[data-page=insights] .row', { hasText: 'No bills yet' })).toHaveText('No bills yetAdd them in Budgets');
});

test('Set a limit: a menu of the categories without one opens the limit sheet', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  await page.getByRole('button', { name: 'Set a limit', exact: true }).click();
  const menu = page.getByRole('listbox', { name: 'Category' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option').first()).toBeFocused();
  // Only categories without a limit are offered.
  await expect(menu.getByRole('option', { name: 'Food' })).toHaveCount(0);
  await menu.getByRole('option', { name: 'Shopping' }).click();
  await settle(page, 700);
  const sheet = page.locator('dialog.sheet-host[open]');
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toContainText('Shopping');
});

test('Settings: Home stays marked, Done sits in the dock, month start and currency pick from lists', async ({ page }) => {
  await boot(page);
  await openSettings(page);
  await expect(page.locator('.tab[data-page=home]')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.tab[aria-current]')).toHaveCount(1);
  await expect(page.locator('section[data-page=settings]').getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
  // Main button on the right, and Reset all data on a line of its own.
  await expect(page.locator('.backup-actions .btn')).toHaveText(['Import backup', 'Back up now']);
  await expect(page.locator('.reset-line button')).toHaveText(['Reset all data']);
  // Month start and currency are rows with the choice and a down chevron.
  await expect(page.locator('.select-row', { hasText: 'Month starts on' })).toContainText('1st');
  await page.getByLabel('Month starts on').selectOption('15');
  expect((await saved(page)).settings.monthStartDay).toBe(15);
  await expect(page.locator('.select-row', { hasText: 'Month starts on' })).toContainText('15th');
  await doneSettings(page);
  await expect(page.locator('.tab[data-page=home]')).toHaveAttribute('aria-current', 'page');
});

test('automatic saving needs a goal, saves once per income and survives reload', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.getByRole('switch', { name: 'Automatic saving' }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick a goal first.');
  await expect(page.getByRole('switch', { name: 'Automatic saving' })).not.toBeChecked();
  await page.getByLabel('Goal', { exact: true }).selectOption({ label: 'Emergency fund' });
  await page.getByRole('switch', { name: 'Automatic saving' }).click();
  await expect(page.getByRole('switch', { name: 'Automatic saving' })).toBeChecked();
  await page.getByRole('link', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Income', exact: true }).click();
  await page.locator('.amount-field input').fill('1000');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  let s = await saved(page);
  const auto = s.goalMoves.filter((m) => m.entryId);
  expect(auto).toHaveLength(1);
  expect(auto[0]).toMatchObject({ goalId: 'g1', amount: 10000, percent: 10 });
  await page.reload();
  await settle(page);
  s = await saved(page);
  expect(s.goalMoves.filter((m) => m.entryId)).toHaveLength(1);
});

test('putting money into a goal never changes the total balance', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('.bar-row', { hasText: 'New headphones' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Put money in' }).click();
  await page.locator('.amount-field input').fill('900');
  await page.getByRole('button', { name: 'Put in', exact: true }).click();
  await settle(page, 900);
  await expect(page.locator('.sheet .row', { hasText: 'Saved' })).toContainText('HK$1,200 / 1,200');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Home' }).click();
  await settle(page);
  await expect(page.locator('.figures')).toContainText('TotalHK$4,393.60');
  await expect(page.locator('.figures')).toContainText('In goalsHK$2,700.00');
  await expect(hero(page)).toHaveText('HK$1,693.60');
});

test('a limit can be set, changed and removed', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  await page.locator('.row', { hasText: 'Shopping' }).click();
  await page.locator('.amount-field input').fill('500');
  await page.getByRole('button', { name: 'Set limit' }).click();
  await settle(page);
  await expect(page.locator('.bar-row', { hasText: 'Shopping' })).toContainText('HK$0 / 500');
  await page.locator('.bar-row', { hasText: 'Shopping' }).click();
  await page.getByRole('button', { name: 'Remove limit' }).click();
  await settle(page);
  await expect(page.locator('.bar-row', { hasText: 'Shopping' })).toHaveCount(0);
});

test('changing the month start recalculates, and changing it back restores the view exactly', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  const view = () => page.locator('section[data-page=budgets]').innerText();
  const original = await view();
  expect(original).toContain('1 to 31 Dec');
  await openSettings(page);
  await page.getByLabel('Month starts on').selectOption('15');
  await doneSettings(page);
  await page.getByRole('link', { name: 'Budgets' }).click();
  await settle(page);
  expect(await view()).toContain('15 Nov to 14 Dec');
  await openSettings(page);
  await page.getByLabel('Month starts on').selectOption('1');
  await doneSettings(page);
  await page.getByRole('link', { name: 'Budgets' }).click();
  await settle(page);
  expect(await view()).toBe(original);
});

test('switching theme saves it and updates theme-color', async ({ page }) => {
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Harbour Night' }).click();
  await settle(page, 400);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('harbour-night');
  expect(await page.locator('meta[name=theme-color]').getAttribute('content')).toBe('#0E1B1F');
  expect((await saved(page)).settings.theme).toBe('harbour-night');
});

test('Settings opens from Home and leaves by Done or any tab', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#page-title')).toHaveText('Budget Bird');
  await openSettings(page);
  await doneSettings(page);
  await expect(page.locator('#page-title')).toHaveText('Budget Bird');
  await openSettings(page);
  await page.getByRole('link', { name: 'Goals' }).click();
  await expect(page.locator('#page-title')).toHaveText('Goals');
  expect(await page.locator('header button, header a').count()).toBe(0);
});

test('user text is shown as text, never as markup', async ({ page }) => {
  await boot(page, { data: 'empty' });
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('.amount-field input').fill('1');
  await page.getByLabel('Name').fill('<img src=x onerror="window.__x=1">');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.locator('.row-name', { hasText: '<img src=x' })).toBeVisible();
  expect(await page.evaluate(() => [window.__x, document.querySelectorAll('main img').length])).toEqual([undefined, 0]);
});

test('Home lists only what needs action: a bill due within 3 days and a budget at 80%+', async ({ page }) => {
  const attention = (p) => p.locator('section[data-page=home] .attention');
  const backedUp = stateFor();
  backedUp.ui.lastBackupAt = new Date('2026-12-10T10:00:00').getTime();
  await boot(page, { state: backedUp });
  await expect(attention(page)).toHaveCount(0);
  await expect(page.locator('section[data-page=home]')).not.toContainText('Recent');

  const s = stateFor();
  // Gym is due in 3 days (listed); Phone plan in 4 (not listed).
  s.bills.push({ id: 'b3', name: 'Gym', amount: 5000, categoryId: 'fun', start: '2026-12-14', every: { unit: 'month', n: 1 }, skipped: [] });
  s.budgets = s.budgets.map((b) => (b.categoryId === 'food' ? { ...b, limit: 70000 } : b)); // food at 93%
  await page.evaluate(([k, t]) => localStorage.setItem(k, t), ['budgetbird.state.v1', JSON.stringify(s)]);
  await page.reload();
  const rows = attention(page).locator('.row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveText('GymDue in 3 days');
  await expect(rows.nth(1)).toHaveText('Food93% used');
  await rows.nth(0).click();
  await expect(page.getByRole('heading', { name: 'Gym' })).toBeVisible();
});

test('This month on Home: the meter against all limits, or a way to set one', async ({ page }) => {
  await boot(page);
  const month = page.locator('section[data-page=home] .section', { hasText: 'This month' });
  // HK$842.20 of HK$1,900: 44% used; HK$1,057.80 over the 21 days left is HK$50 a day.
  await expect(month.locator('.meter')).toHaveText('This month44% usedResets in 21 days · HK$50 a day within limits');
  await month.locator('.meter').click();
  await expect(page.locator('#page-title')).toHaveText('Budgets');
  const s = stateFor();
  s.budgets = [];
  await page.evaluate(([k, t]) => localStorage.setItem(k, t), ['budgetbird.state.v1', JSON.stringify(s)]);
  await page.reload();
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(month.locator('.row')).toHaveText('SpentHK$842.20');
  await month.getByRole('button', { name: 'Set a limit' }).click();
  await expect(page.locator('#page-title')).toHaveText('Budgets');
});

test('the goal that is behind this month gets one line at the top of Goals', async ({ page }) => {
  await boot(page, { route: 'goals' });
  const nudge = page.locator('section[data-page=goals] .nudge .row');
  await expect(nudge).toHaveText('HK$225 this month for New headphonesPut money in');
  await nudge.getByRole('button', { name: 'Put money in New headphones' }).click();
  await expect(page.getByRole('heading', { name: 'Into New headphones' })).toBeVisible();
  await expect(page.locator('.amount-field input')).toHaveValue('225');
});
