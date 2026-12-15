// Any currency, in the phone's own number style: Get started asks for it (guessing from the
// region), Settings changes it, and amounts read and type the way the phone writes numbers.
import { test, expect } from '@playwright/test';
import { boot, saved, settle, stateFor, openSettings } from './boot.js';

const setup = (page) => page.locator('.setup');
const hero = (page) => page.locator('section[data-page=home] .hero-figure');
/** Intl may use no-break spaces ("4,80 €"). */
const spaced = (page, sel) => page.locator(sel).evaluate((el) => el.textContent.replace(/[  ]/g, ' '));

test.describe('on a German phone', () => {
  test.use({ locale: 'de-DE' });

  test('Get started guesses the euro; amounts read 1.234,80 € and take a decimal comma', async ({ page }) => {
    await boot(page, { data: 'none' });
    const s = setup(page);
    await s.getByRole('button', { name: 'Start' }).click();
    await expect(s.locator('.bubble-text')).toHaveText('Which currency do you use?');
    await expect(s.getByLabel('Currency')).toHaveValue('EUR');
    expect(await spaced(page, '.setup .form-note')).toBe('Amounts will look like 1.234,50 €.');
    await s.getByRole('button', { name: 'Next' }).click();
    await expect(s.getByLabel('Money you have now')).toHaveAttribute('placeholder', '0,00');
    await expect(s.locator('.amount-field .currency')).toHaveText('€');
    await s.getByLabel('Money you have now').fill('1.234,80');
    await s.getByRole('button', { name: 'Next' }).click();
    // Month start, quick spends, budgets, look and feel, the tour.
    for (let i = 0; i < 5; i++) await s.getByRole('button', { name: 'Skip' }).click();
    await expect(s).toHaveCount(0);
    const state = await saved(page);
    expect(state.settings.currency).toBe('EUR');
    expect(state.entries[0].amount).toBe(123480);
    await settle(page, 400);
    await expect.poll(() => spaced(page, 'section[data-page=home] .hero-figure')).toBe('1.234,80 €');

    // A spend typed with the comma the German keypad has.
    await page.getByRole('button', { name: 'Spend', exact: true }).click();
    await page.locator('.amount-field input').fill('4,80');
    await page.getByLabel('Name').fill('Brezel');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await settle(page);
    expect((await saved(page)).entries.find((e) => e.name === 'Brezel').amount).toBe(480);
    await expect.poll(() => spaced(page, 'section[data-page=home] .hero-figure')).toBe('1.230,00 €');
    // Editing it shows the comma back.
    await page.getByRole('link', { name: 'Activity' }).click();
    await page.locator('.feed .row', { hasText: 'Brezel' }).click();
    await expect(page.getByRole('heading', { name: 'Edit entry' })).toBeVisible();
    await expect(page.locator('dialog[open] .amount-field input')).toHaveValue('4,80');
  });
});

test('changing the currency in Settings relabels every amount, without converting', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const before = await saved(page);
  const select = page.getByLabel('Currency');
  await expect(select).toHaveValue('HKD');
  await select.selectOption('GBP');
  await expect(page.locator('.toast')).toContainText('Now in British Pound. Amounts weren’t converted.');
  const after = await saved(page);
  expect(after.settings.currency).toBe('GBP');
  expect(after.entries).toEqual(before.entries);
  await expect(page.locator('section[data-page=settings] .tile-figure').first()).toHaveText('£');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(hero(page)).toHaveText('£2,593.60');
  // Yen has no minor unit: whole amounts.
  await openSettings(page);
  await page.getByLabel('Currency').selectOption('JPY');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(hero(page)).toHaveText('¥2,594');
});

test('hidden amounts keep the chosen symbol', async ({ page }) => {
  const state = stateFor('sample');
  state.settings = { ...state.settings, currency: 'EUR', hideAmounts: true };
  await boot(page, { state });
  await expect(hero(page)).toHaveText('€••••');
});
