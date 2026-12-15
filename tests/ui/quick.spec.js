// QUICK-SPEND-AND-BIRD-CHECK.md: Home has only Spend and Income; quick spends are chips in the
// Spend sheet and are edited in Settings; and the bird asks when a spend first takes a category
// over its limit (once per budget month; revised by Max on 2026-12-15).
// In the sample, Food has HK$653 spent of HK$1,200 this month (HK$547 left).
import { test, expect } from '@playwright/test';
import { boot, settle, saved, stateFor, openSettings, openSpend, presetChip, TODAY } from './boot.js';

const hero = (page) => page.locator('.hero-figure');
const bubble = (page) => page.locator('dialog.bird-check[open] .bubble');
const sheetButton = (page, name) => page.locator('dialog.sheet-host[open] .sheet-foot').getByRole('button', { name, exact: true });

/** Spend `amount` in the sheet (Food by default) and press Add. */
async function spend(page, amount, { name } = {}) {
  await openSpend(page);
  await page.locator('dialog[open] .amount-field input').fill(amount);
  if (name) await page.getByLabel('Name').fill(name);
  await sheetButton(page, 'Add').click();
}
/** Wait until the bird has sat down and the bubble shows. */
const asked = (page) => page.locator('dialog.bird-check[data-shown]').waitFor();

/** Count every bird check that opens, however briefly. */
async function countChecks(page) {
  await page.addInitScript(() => {
    window.__asked = 0;
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches('dialog.bird-check')) window.__asked++;
    }).observe(document, { childList: true, subtree: true });
  });
}
const checks = (page) => page.evaluate(() => window.__asked);

/** Record the tones Web Audio starts (frequency of each voice), with when they started. */
async function listenForTones(page) {
  await page.addInitScript(() => {
    window.__tones = [];
    const AC = window.AudioContext || window.webkitAudioContext;
    const make = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () {
      const osc = make.call(this);
      const set = osc.frequency.setValueAtTime.bind(osc.frequency);
      osc.frequency.setValueAtTime = (v, t) => {
        window.__tones.push({ f: v, at: performance.now() });
        return set(v, t);
      };
      return osc;
    };
  });
}

test.describe('Home and quick spends', () => {
  test('Home has Income and Spend just above the tabs (Spend on the right), no chips and no card, and fits one screen at 390×844', async ({ page }) => {
    await boot(page);
    await settle(page, 400);
    const home = page.locator('section[data-page=home]');
    const pair = page.locator('#dock .quick-actions');
    await expect(pair.getByRole('button')).toHaveText(['Income', 'Spend']);
    // In thumb reach: the pair sits in the bottom fifth, Spend on the right half.
    const spendBox = await pair.getByRole('button', { name: 'Spend' }).boundingBox();
    expect(spendBox.y).toBeGreaterThan(844 * 0.8 - 100);
    expect(spendBox.x).toBeGreaterThan(390 / 2 - 10);
    await expect(home.locator('.chip')).toHaveCount(0);
    await expect(home.locator('.card')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  });

  test('the Spend sheet opens with the quick spends first; Income has none unless income presets exist', async ({ page }) => {
    await boot(page);
    await openSpend(page);
    const first = page.locator('dialog[open] form > *').first();
    await expect(first).toHaveClass(/preset-slot/);
    await expect(first.locator('.chip')).toHaveCount(3);
    // A new entry has no Spending/Income switch: Home already asked which.
    await expect(page.locator('dialog[open]').getByRole('button', { name: 'Spending', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await settle(page, 600);
    await page.locator('#dock').getByRole('button', { name: 'Income', exact: true }).click();
    await settle(page, 600);
    await expect(page.locator('dialog[open] .sheet-title')).toHaveText('Add income');
    await expect(page.locator('dialog[open] .preset-slot .chip')).toHaveCount(0);
  });

  test('a preset chip saves exactly one entry, with the right cents and today’s date', async ({ page }) => {
    await boot(page);
    const before = (await saved(page)).entries.length;
    await openSpend(page);
    await presetChip(page, 'Bubble tea').click();
    await settle(page, 1200);
    const entries = (await saved(page)).entries;
    expect(entries).toHaveLength(before + 1);
    expect(entries.at(-1)).toMatchObject({ name: 'Bubble tea', amount: 2800, type: 'out', categoryId: 'food', date: TODAY });
    await expect(hero(page)).toHaveText('HK$2,565.60');
  });

  test('Settings → Quick spends: add, edit, reorder and delete; a 7th is refused', async ({ page }) => {
    await boot(page, { route: 'home' });
    await openSettings(page);
    await page.getByRole('button', { name: 'Edit quick spends' }).click();
    const sheet = page.locator('dialog[open] .sheet');
    // Add
    await sheet.getByRole('button', { name: 'Add quick spend' }).click();
    await sheet.getByLabel('Name').fill('Coffee');
    await sheet.locator('.amount-field input').fill('$38');
    await sheet.locator('.sheet-foot').getByRole('button', { name: 'Add' }).click();
    await expect(sheet.getByRole('button', { name: 'Edit Coffee' })).toBeVisible();
    // Edit: rename and change the amount
    await sheet.getByRole('button', { name: 'Edit MTR' }).click();
    await sheet.getByLabel('Name').fill('MTR to school');
    await sheet.locator('.amount-field input').fill('13.1');
    await sheet.locator('.sheet-foot').getByRole('button', { name: 'Save' }).click();
    await expect(sheet.getByRole('button', { name: 'Edit MTR to school' })).toBeVisible();
    // Reorder
    await sheet.getByRole('button', { name: 'Move Coffee up' }).click();
    let presets = (await saved(page)).presets;
    expect(presets.map((p) => p.name)).toEqual(['Canteen lunch', 'MTR to school', 'Coffee', 'Bubble tea']);
    expect(presets.find((p) => p.name === 'Coffee').amount).toBe(3800);
    expect(presets.find((p) => p.name === 'MTR to school').amount).toBe(1310);
    // Delete (the sheet closes so its Undo can be tapped)
    await sheet.getByRole('button', { name: 'Edit Bubble tea' }).click();
    await sheet.getByRole('button', { name: 'Remove quick spend' }).click();
    await settle(page, 500);
    expect((await saved(page)).presets.map((p) => p.name)).toEqual(['Canteen lunch', 'MTR to school', 'Coffee']);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await saved(page)).presets.map((p) => p.name)).toEqual(['Canteen lunch', 'MTR to school', 'Coffee', 'Bubble tea']);
    // Up to six, then Add is gone and says why.
    await settle(page, 300);
    await page.getByRole('button', { name: 'Edit quick spends' }).click();
    for (const n of ['Snack', 'Bus']) {
      await sheet.getByRole('button', { name: 'Add quick spend' }).click();
      await sheet.getByLabel('Name').fill(n);
      await sheet.locator('.amount-field input').fill('5');
      await sheet.locator('.sheet-foot').getByRole('button', { name: 'Add' }).click();
      await expect(sheet.getByRole('button', { name: `Edit ${n}` })).toBeVisible();
    }
    await expect(sheet.getByRole('button', { name: 'Add quick spend' })).toHaveCount(0);
    await expect(sheet.getByText('6 is the most. Remove one to add another.')).toBeVisible();
    expect((await saved(page)).presets).toHaveLength(6);
  });

  test('a 7th quick spend is refused from the Spend sheet too: "Add to quick spends" is not offered', async ({ page }) => {
    const s = stateFor();
    for (const n of ['A', 'B', 'C']) s.presets.push({ id: `p${n}`, name: n, type: 'out', amount: 100, categoryId: 'food' });
    await boot(page, { state: s });
    await openSpend(page);
    await expect(page.getByText('Add to quick spends')).toBeHidden();
    await expect(page.locator('dialog[open] .preset-slot .chip')).toHaveCount(6);
  });
});

test.describe('the bird checks when a spend first goes over a limit', () => {
  test('a spend that crosses its limit: nothing is saved until you answer; the bubble is an alertdialog in the lower half', async ({ page }) => {
    await boot(page);
    const before = (await saved(page)).entries.length;
    await spend(page, '600', { name: 'Rice cooker' });
    await asked(page);
    expect((await saved(page)).entries).toHaveLength(before);
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Change it' })).toBeFocused();
    // The sheet's own buttons step back while the bubble asks.
    await expect(page.locator('dialog.sheet-host[open] .sheet-foot')).toHaveClass(/waiting/);
    const text = await page.locator('.bubble-text').textContent();
    // Every line says the category and how far over (HK$653 + HK$600 of HK$1,200).
    expect(text).toContain('Food');
    expect(text).toContain('HK$53.00');
    expect(text).not.toMatch(/[{}?]/);
    // Screen readers read the message: it describes the dialog.
    const described = await dialog.getAttribute('aria-describedby');
    await expect(page.locator(`#${described}`)).toHaveText(text);
    // The bubble and its buttons sit in the lower half.
    const b = await bubble(page).boundingBox();
    expect(b.y).toBeGreaterThan(844 / 2);
    // The bird sits in the logo's pose above Add.
    await expect(page.locator('.flight-bird[data-pose=sit]')).toBeVisible();
    // Taps behind the bubble are blocked: the sheet's Add can't be reached.
    const add = await sheetButton(page, 'Add').boundingBox();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('dialog')?.className, [add.x + 20, add.y + add.height / 2]);
    expect(hit).toBe('bird-check');
  });

  test('Change it saves nothing, the bird flies off without the coin, and the sheet keeps what you typed', async ({ page }) => {
    await boot(page);
    const before = (await saved(page)).entries.length;
    await spend(page, '600', { name: 'Rice cooker' });
    await asked(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Change it' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.locator('.flight-bird')).toHaveAttribute('data-kind', 'leave');
    await settle(page, 1200);
    expect((await saved(page)).entries).toHaveLength(before);
    await expect(page.locator('dialog.sheet-host[open]')).toHaveCount(1);
    await expect(page.locator('dialog[open] .amount-field input')).toHaveValue('600');
    await expect(page.getByLabel('Name')).toHaveValue('Rice cooker');
    await expect(hero(page)).toHaveText('HK$2,593.60');
  });

  test('Escape is Change it', async ({ page }) => {
    await boot(page);
    await spend(page, '600');
    await asked(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.locator('dialog.sheet-host[open]')).toHaveCount(1);
  });

  test('Log it saves exactly one entry, the bird leaves with the coin, and the alert does not slide in as well', async ({ page }) => {
    await boot(page);
    const before = (await saved(page)).entries.length;
    await spend(page, '600', { name: 'Rice cooker' });
    await asked(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Log it' }).click();
    await expect(page.locator('.flight-bird')).toHaveAttribute('data-kind', 'out');
    await settle(page, 2000);
    const s = await saved(page);
    expect(s.entries).toHaveLength(before + 1);
    expect(s.entries.filter((e) => e.name === 'Rice cooker')).toMatchObject([{ amount: 60000, categoryId: 'food', date: TODAY }]);
    await expect(hero(page)).toHaveText('HK$1,993.60');
    await expect(page.locator('.toast', { hasText: /limit/ })).toHaveCount(0);
    expect(s.ui.alertsShown).toEqual(expect.arrayContaining(['2026-12-01|food|over']));
    // It still shows under Needs attention.
    await expect(page.locator('section[data-page=home] .attention')).toContainText('Food');
  });

  test('a preset chip that crosses its limit asks, Change it keeps the sheet open; once over, the next one saves at once', async ({ page }) => {
    const s = stateFor();
    s.budgets = [{ categoryId: 'food', limit: 66000 }]; // HK$653 spent of HK$660: a lunch crosses it
    await countChecks(page);
    await boot(page, { state: s });
    const before = (await saved(page)).entries.length;
    await openSpend(page);
    await presetChip(page, 'Canteen lunch').click();
    await asked(page);
    await expect(page.locator('.bubble-text')).toContainText('Food');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Change it' }).click();
    await settle(page, 300);
    expect((await saved(page)).entries).toHaveLength(before);
    await expect(page.locator('dialog.sheet-host[open]')).toHaveCount(1);
    await presetChip(page, 'Canteen lunch').click();
    await asked(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Log it' }).click();
    await settle(page, 1800);
    expect((await saved(page)).entries).toHaveLength(before + 1);
    expect(await checks(page)).toBe(2);
    // Food is over now: the next lunch saves without asking again this month.
    await openSpend(page);
    await presetChip(page, 'Canteen lunch').click();
    await settle(page, 1800);
    expect(await checks(page)).toBe(2);
    expect((await saved(page)).entries).toHaveLength(before + 2);
  });

  test('an edit that raises an amount over the limit asks; one that lowers it does not', async ({ page }) => {
    const s = stateFor();
    s.entries.push({ id: 'e-big', type: 'out', name: 'Hotpot', amount: 20000, categoryId: 'food', date: TODAY, note: '', createdAt: Date.now() + 1e6 });
    await boot(page, { state: s, route: 'activity' });
    await page.locator('.feed button.row', { hasText: 'Hotpot' }).click();
    await page.locator('dialog[open] .amount-field input').fill('150');
    await sheetButton(page, 'Save').click();
    await settle(page, 600);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.locator('.feed button.row', { hasText: 'Hotpot' }).click();
    await page.locator('dialog[open] .amount-field input').fill('800'); // 803 + 800 = 1,603 of 1,200
    await sheetButton(page, 'Save').click();
    await asked(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Log it' }).click();
    await settle(page, 1800);
    expect((await saved(page)).entries.find((e) => e.id === 'e-big').amount).toBe(80000);
  });

  test('two checks in a row never say the same thing twice', async ({ page }) => {
    await boot(page);
    await spend(page, '600');
    await asked(page);
    const first = await page.locator('.bubble-text').textContent();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Change it' }).click();
    await settle(page, 300);
    await sheetButton(page, 'Add').click();
    await asked(page);
    expect(await page.locator('.bubble-text').textContent()).not.toBe(first);
  });

  test('no check for income, goal money, a bill paid, a category without a limit, or with the setting off', async ({ page }) => {
    const s = stateFor();
    s.budgets.push({ categoryId: 'phone', limit: 100 }); // the phone bill alone is over this
    await countChecks(page);
    await boot(page, { state: s });
    const start = (await saved(page)).entries.length;
    // Income
    await page.getByRole('button', { name: 'Income', exact: true }).click();
    await page.locator('dialog[open] .amount-field input').fill('9000');
    await sheetButton(page, 'Add').click();
    await settle(page, 900);
    // A category without a limit (Shopping)
    await openSpend(page);
    await page.locator('dialog[open] .amount-field input').fill('5000');
    await page.locator('dialog[open] .menu-btn').click();
    await page.getByRole('option', { name: 'Shopping' }).click();
    await sheetButton(page, 'Add').click();
    await settle(page, 900);
    // Goal money
    await page.getByRole('link', { name: 'Goals' }).click();
    await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Put money in', exact: true }).click();
    await page.locator('dialog[open] .amount-field input').fill('700');
    await sheetButton(page, 'Put in').click();
    await settle(page, 900);
    await page.keyboard.press('Escape');
    await settle(page, 600);
    // A bill paid
    await page.getByRole('link', { name: 'Insights' }).click();
    await page.locator('#dock').getByRole('button', { name: 'Due', exact: true }).click();
    await page.locator('button.row', { hasText: 'Phone plan' }).first().click();
    await page.getByRole('button', { name: 'Mark as paid' }).click();
    await settle(page, 1200);
    expect(await checks(page)).toBe(0);
    const s2 = await saved(page);
    expect(s2.entries).toHaveLength(start + 3); // the income, the shopping and the bill
    expect(s2.goalMoves.filter((m) => m.amount === 70000)).toHaveLength(1);
    // The setting off: a spend over its limit saves at once.
    await page.getByRole('link', { name: 'Home' }).click();
    await openSettings(page);
    const sw = page.getByRole('switch', { name: 'Ask before going over budget' });
    await expect(sw).toBeChecked();
    await sw.click();
    expect((await saved(page)).settings.askOver).toBe(false);
    await page.getByRole('link', { name: 'Home' }).click();
    const before = (await saved(page)).entries.length;
    await spend(page, '600');
    await settle(page, 900);
    expect(await checks(page)).toBe(0);
    expect((await saved(page)).entries).toHaveLength(before + 1);
  });

  test('with Reduce Motion the check still happens: the bird and bubble fade in without flying', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await spend(page, '600');
    await asked(page);
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.locator('.flight-bird[data-pose=sit]')).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Log it' }).click();
    await settle(page, 600);
    await expect(page.locator('.flight-bird')).toBeHidden();
    await expect(hero(page)).toHaveText('HK$1,993.60');
  });

  test('with Bird flights off the check still happens', async ({ page }) => {
    const s = stateFor();
    s.settings.flights = false;
    await boot(page, { state: s });
    await spend(page, '600');
    await asked(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Change it' }).click();
    await settle(page, 400);
    await expect(page.locator('.flight-bird')).toBeHidden();
  });

  test('the low budget tone plays when the bubble appears, and nothing else until a button is tapped', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Web Audio runs without a gesture prompt only in Chromium here');
    await listenForTones(page);
    await boot(page);
    await spend(page, '600');
    await asked(page);
    await settle(page, 400);
    const shown = Number(await page.locator('dialog.bird-check').getAttribute('data-shown'));
    let tones = await page.evaluate(() => window.__tones);
    expect(tones.map((t) => t.f)).toEqual([262]);
    expect(Math.abs(tones[0].at - shown)).toBeLessThan(50);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Log it' }).click();
    await settle(page, 1500);
    tones = await page.evaluate(() => window.__tones);
    expect(tones.map((t) => t.f)).toEqual([262, 990]); // then the spend's falling tick, and no alert tone
  });
});
