// FEATURES-2.md §12, on screen: Get started, Face ID (mock WebAuthn), Hide amounts,
// categories, search, money owed, the This month meter, Back up now, Fix my balance and the
// icon badge (mock Badging API). The sums themselves are tested in tests/logic/features2.spec.js.
import { test, expect } from '@playwright/test';
import { boot, saved, settle, stateFor, openSettings, TODAY, KEY } from './boot.js';
import { reviewState } from '../fixtures/review.js';

const hero = (page) => page.locator('section[data-page=home] .hero-figure');
const totalBtn = (page) => page.getByRole('button', { name: /^Total .*Fix my balance$/ });
const totalText = (page) => page.locator('section[data-page=home] .figure-btn');
const setup = (page) => page.locator('.setup');
const at = (time) => new Date(`${TODAY}T${time}`);

/** The page can be sent to the background and brought back. */
const visibility = (page) =>
  page.addInitScript(() => {
    let vis = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => vis, configurable: true });
    window.__setVis = (v) => {
      vis = v;
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
async function away(page, from, to) {
  await page.evaluate(() => window.__setVis('hidden'));
  await page.clock.setFixedTime(at(to));
  await page.evaluate(() => window.__setVis('visible'));
  await settle(page, 300);
}

/* ---------- Get started (§1) ---------- */

test('Get started: first launch only, and Skip keeps the defaults', async ({ page }) => {
  await boot(page, { data: 'none' });
  await expect(setup(page)).toBeVisible();
  await expect(setup(page).locator('.bubble-text')).toHaveText('Hi, I’m Budget Bird. I’ll help you keep track of your money.');
  // Nothing behind it can be reached while it shows.
  expect(await page.locator('#main').getAttribute('inert')).toBe('');
  await setup(page).getByRole('button', { name: 'Start' }).click();
  // Currency, balance, month start, quick spends, budgets, look and feel, the tour.
  for (let i = 0; i < 7; i++) await setup(page).getByRole('button', { name: 'Skip' }).click();
  await expect(setup(page)).toHaveCount(0);
  const s = await saved(page);
  expect(s.entries).toEqual([]);
  expect(s.presets).toEqual([]);
  expect(s.budgets).toEqual([]);
  // The currency is the guess from the browser's region (en-US in the tests).
  expect(s.settings).toMatchObject({ theme: 'budget-bird', currency: 'USD', monthStartDay: 1, sound: true, flights: true, hideAmounts: false, lock: null });
  expect(s.ui.setupDone).toBe(true);
  await page.reload();
  await settle(page, 400);
  await expect(setup(page)).toHaveCount(0);
  await expect(hero(page)).toHaveText('$0.00');
});

test('Get started is not shown when there is a save already', async ({ page }) => {
  await boot(page);
  await settle(page, 400);
  await expect(setup(page)).toHaveCount(0);
});

test('Get started: completing every step makes the expected state', async ({ page }) => {
  await boot(page, { data: 'none' });
  const s = setup(page);
  await s.getByRole('button', { name: 'Start' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('Which currency do you use?');
  await expect(s.getByLabel('Currency')).toHaveValue('USD');
  await s.getByLabel('Currency').selectOption('JPY');
  await s.getByLabel('Currency').selectOption('HKD');
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('How much money do you have right now?');
  // The steps after it already use the currency picked.
  await expect(s.locator('.amount-field .currency')).toHaveText('HK$');
  await s.getByLabel('Money you have now').fill('520');
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('When does your money usually come in?');
  await s.getByRole('radio', { name: '15', exact: true }).click();
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('What do you buy most?');
  // No suggested prices: one turned on without a price asks for it.
  await expect(s.getByLabel('Lunch amount')).toHaveValue('');
  await s.getByLabel('Use Coffee').check();
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.form-error')).toHaveText('Enter an amount.');
  await s.getByLabel('Use Coffee').uncheck();
  await s.getByLabel('Use Lunch').check();
  await s.getByLabel('Lunch amount').fill('48');
  // Typing a price turns a suggestion on.
  await s.getByLabel('Bus fare amount').fill('13');
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('Want limits for any of these?');
  await s.getByLabel('Food limit').fill('1,200');
  await s.getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.bubble-text')).toHaveText('Make me yours.');
  await s.getByRole('button', { name: /Apple Dark/ }).click();
  await s.getByRole('button', { name: 'Next' }).click();
  for (const tip of ['Tap Spend to log money going out.', 'I’ll check with you before you go over budget.', 'Swipe left on any entry to delete it. Back up often in Settings.']) {
    await expect(s.locator('.bubble-text')).toHaveText(tip);
    await s.getByRole('button', { name: 'Next' }).click();
  }
  await expect(s.locator('.bubble-text')).toHaveText('If my numbers don’t match your wallet, tap Total to fix them.');
  await s.getByRole('button', { name: 'Done' }).click();
  await expect(s).toHaveCount(0);

  const state = await saved(page);
  expect(state.entries).toHaveLength(1);
  expect(state.entries[0]).toMatchObject({ type: 'in', name: 'Opening balance', amount: 52000, categoryId: 'adjust', date: TODAY });
  expect(state.settings).toMatchObject({ monthStartDay: 15, theme: 'apple-dark', currency: 'HKD' });
  expect(state.presets.map(({ name, amount, categoryId, type }) => ({ name, amount, categoryId, type }))).toEqual([
    { name: 'Lunch', amount: 4800, categoryId: 'food', type: 'out' },
    { name: 'Bus fare', amount: 1300, categoryId: 'transport', type: 'out' },
  ]);
  expect(state.budgets).toEqual([{ categoryId: 'food', limit: 120000 }]);
  expect(state.ui.setupDone).toBe(true);
  await expect(hero(page)).toHaveText('HK$520.00');
  // The opening balance is not income.
  await page.getByRole('link', { name: 'Insights' }).click();
  await expect(page.locator('section[data-page=insights]')).toContainText('No income or spending this month');
});

test('Get started: replaying it from Settings and pressing Next all the way changes nothing', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const before = await saved(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  const s = setup(page);
  await s.getByRole('button', { name: 'Start' }).click();
  // The currency step shows the save's own (HK$ for one from before the setting).
  await expect(s.getByLabel('Currency')).toHaveValue('HKD');
  for (let i = 0; i < 6; i++) await s.getByRole('button', { name: 'Next' }).click();
  for (let i = 0; i < 3; i++) await s.getByRole('button', { name: 'Next' }).click();
  await s.getByRole('button', { name: 'Done' }).click();
  await expect(s).toHaveCount(0);
  const after = await saved(page);
  for (const key of ['entries', 'presets', 'budgets', 'bills', 'goals', 'goalMoves', 'settings']) expect(after[key], key).toEqual(before[key]);
  await expect(page.locator('#page-title')).toHaveText('Budget Bird');
});

/* ---------- Lock with Face ID (§2), with a mock platform authenticator ---------- */

const mockAuthenticator = (page) =>
  page.addInitScript(() => {
    window.__auth = { bad: false, gets: 0 };
    let pair = null;
    const rawId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        async create() {
          pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
          const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
          return { rawId, response: { getPublicKey: () => spki, getPublicKeyAlgorithm: () => -7 } };
        },
        async get(opts) {
          window.__auth.gets++;
          // An absolute URL: WebKit can't resolve a bare path from an init script.
          const W = await import(new URL('/budget-bird/js/logic/webauthn.js', location.href).href);
          const p = opts.publicKey;
          const enc = new TextEncoder();
          const auth = new Uint8Array(37);
          auth.set(await sha(enc.encode(p.rpId)), 0);
          auth[32] = 0x05; // user present, user verified
          const client = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge: W.toB64url(p.challenge), origin: location.origin }));
          const signed = new Uint8Array(69);
          signed.set(auth, 0);
          signed.set(await sha(client), 37);
          const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, signed));
          if (window.__auth.bad) raw[7] ^= 1;
          // Exact buffers, as an authenticator gives them (TextEncoder's can be larger than its view).
          return { rawId, response: { clientDataJSON: client.slice().buffer, authenticatorData: auth.buffer, signature: W.rawToDer(raw).slice().buffer } };
        },
      },
    });
    if (typeof window.PublicKeyCredential !== 'function') window.PublicKeyCredential = function PublicKeyCredential() {};
  });

test('Face ID: a valid signature unlocks and a bad one doesn’t; locks after a minute away; off needs an unlock', async ({ page }) => {
  await mockAuthenticator(page);
  await visibility(page);
  await boot(page, { route: 'settings' });
  const lockSwitch = page.getByRole('switch', { name: 'Lock with Face ID' });
  // The warning is said once, as the lock goes on, not as small text under the switch.
  await expect(page.locator('section[data-page=settings]')).not.toContainText('encrypted');
  await lockSwitch.click();
  await expect(lockSwitch).toBeChecked();
  await expect(page.locator('.toast')).toContainText('Your data isn’t encrypted. It only stops others using it.');
  const lock = (await saved(page)).settings.lock;
  expect(lock).toMatchObject({ id: 'AQIDBAUGBwg' });
  expect(lock.key.length).toBeGreaterThan(80);

  // Off needs one good unlock: a bad signature keeps it on.
  await page.evaluate(() => (window.__auth.bad = true));
  await lockSwitch.click();
  await settle(page, 300);
  await expect(lockSwitch).toBeChecked();
  expect((await saved(page)).settings.lock).toEqual(lock);

  // 59 seconds away: still open. A minute or more: locked, with no figures to see.
  await page.getByRole('link', { name: 'Home' }).click();
  await away(page, '10:00:00', '10:00:59');
  await expect(page.locator('.lock-screen')).toHaveCount(0);
  await away(page, '10:00:59', '10:02:00');
  const screen = page.locator('.lock-screen');
  await expect(screen).toBeVisible();
  await expect(screen).not.toContainText('HK$');
  expect(await page.locator('#main').getAttribute('inert')).toBe('');
  await expect(hero(page)).toHaveText('HK$••••');
  // The Unlock button is in the bottom half.
  const box = await screen.getByRole('button', { name: 'Unlock', exact: true }).boundingBox();
  expect(box.y).toBeGreaterThan(844 / 2);

  await screen.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(screen.locator('.lock-note')).toHaveText('That didn’t unlock. Try again.');
  await expect(screen).toBeVisible();
  await page.evaluate(() => (window.__auth.bad = false));
  await screen.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.locator('.lock-screen')).toHaveCount(0);
  await expect(hero(page)).toHaveText('HK$2,593.60');

  // It locks on launch too.
  await page.reload();
  await expect(page.locator('.lock-screen')).toBeVisible();
});

test('Face ID and the monthly review: it waits for the unlock, and locking closes it', async ({ page }) => {
  await mockAuthenticator(page);
  await visibility(page);
  await boot(page, { state: reviewState(), route: 'settings' });
  await page.getByRole('switch', { name: 'Lock with Face ID' }).click();
  // November's review not seen yet (as another tab might leave it), then a minute away: the lock
  // comes first, the review after it. (A reload would lose the mock authenticator's key.)
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.ui.alertsShown = [];
    const text = JSON.stringify(s);
    localStorage.setItem(k, text);
    dispatchEvent(new StorageEvent('storage', { key: k, newValue: text }));
  }, KEY);
  await away(page, '10:00:00', '10:02:00');
  const screen = page.locator('.lock-screen');
  await expect(screen).toBeVisible();
  await settle(page, 400);
  await expect(page.locator('.review')).toHaveCount(0);
  await screen.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(screen).toHaveCount(0);
  await expect(page.locator('.review')).toBeVisible();
  // A minute away with it open: locked, the review gone with its figures, and nothing behind reachable.
  await away(page, '10:02:00', '10:04:00');
  await expect(screen).toBeVisible();
  await expect(page.locator('.review')).toHaveCount(0);
  await settle(page, 400);
  expect(await page.locator('#main').getAttribute('inert')).toBe('');
});

test('Face ID: turning it off works after a good unlock', async ({ page }) => {
  await mockAuthenticator(page);
  await boot(page, { route: 'settings' });
  const lockSwitch = page.getByRole('switch', { name: 'Lock with Face ID' });
  await lockSwitch.click();
  await expect(lockSwitch).toBeChecked();
  await lockSwitch.click();
  await expect(lockSwitch).not.toBeChecked();
  expect((await saved(page)).settings.lock).toBeNull();
});

test('Face ID: “Can’t unlock?” can reset, which removes the lock and starts Get started', async ({ page }) => {
  const s = stateFor();
  s.settings.lock = { id: 'AQIDBAUGBwg', key: 'AAAA' };
  await boot(page, { state: s });
  const screen = page.locator('.lock-screen');
  await expect(screen).toBeVisible();
  await screen.getByRole('button', { name: 'Can’t unlock?' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Reset all data' }).click();
  await expect(screen).toHaveCount(0);
  await expect(setup(page)).toBeVisible();
  const after = await saved(page);
  expect(after.entries).toEqual([]);
  expect(after.settings.lock).toBeNull();
});

/* ---------- Hide amounts (§3) ---------- */

const MONEY = /HK\$\s?\d|\d[\d,]*\.\d\d\b|\d,\d{3}/;

test('Hide amounts: no figure shows on any page, and every return hides them again', async ({ page }) => {
  await visibility(page);
  const s = stateFor();
  s.settings.hideAmounts = true;
  await boot(page, { state: s });
  for (const route of ['home', 'activity', 'budgets', 'goals', 'insights', 'settings', 'owed']) {
    await page.goto(`/budget-bird/#${route}`);
    await settle(page, 400);
    const text = await page.evaluate((r) => document.querySelector(`section[data-page=${r}]`).innerText + document.getElementById('dock').innerText, route);
    expect(text, route).not.toMatch(MONEY);
  }
  await page.goto('/budget-bird/#home');
  await settle(page, 400);
  await expect(hero(page)).toHaveText('HK$••••');
  await expect(totalText(page)).toHaveText('HK$••••');
  // The pair figures keep the same width: HK$•••• / ••••, and the bars stay.
  await page.getByRole('link', { name: 'Budgets' }).click();
  const food = page.locator('section[data-page=budgets] button.bar-row', { hasText: 'Food' });
  await expect(food.locator('.row-figure')).toHaveText('HK$•••• / ••••');
  await expect(food.locator('.bar')).toBeVisible();
  // A tap on the balance shows them; coming back from the background hides them again.
  await page.getByRole('link', { name: 'Home' }).click();
  await hero(page).click();
  await settle(page, 400);
  await expect(hero(page)).toHaveText('HK$2,593.60');
  await away(page, '10:00:00', '10:00:10');
  await expect(hero(page)).toHaveText('HK$••••');
});

// Max (2026-12-22): amounts hidden with a tap came back after a restart. The choice is saved.
test('amounts hidden with a tap stay hidden after a reload, and shown ones stay shown', async ({ page }) => {
  await boot(page);
  await expect(hero(page)).toHaveText('HK$2,593.60');
  await hero(page).click();
  await expect(hero(page)).toHaveText('HK$••••');
  expect((await saved(page)).ui.amountsHidden).toBe(true);
  await page.reload();
  await page.locator('#splash').waitFor({ state: 'detached' });
  await expect(hero(page)).toHaveText('HK$••••');
  await expect(totalText(page)).toHaveText('HK$••••');
  await hero(page).click();
  await expect(hero(page)).toHaveText('HK$2,593.60');
  expect((await saved(page)).ui.amountsHidden).toBe(false);
  await page.reload();
  await page.locator('#splash').waitFor({ state: 'detached' });
  await expect(hero(page)).toHaveText('HK$2,593.60');
});

test('Hide amounts: the bird’s check says •••• too', async ({ page }) => {
  await boot(page);
  await hero(page).click();
  await settle(page, 300);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('dialog[open] .amount-field input').fill('600');
  await page.locator('dialog[open] .sheet-foot .btn.primary').click();
  const bubble = page.locator('dialog.bird-check .bubble-text');
  await expect(bubble).toBeVisible();
  await expect(bubble).not.toHaveText(MONEY);
  await expect(bubble).toContainText('••••');
});

/* ---------- Categories (§4) ---------- */

test('categories: a rename keeps history and limit; archive leaves the pickers; a used one can’t be deleted', async ({ page }) => {
  await boot(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Edit categories' }).click();
  const sheet = page.locator('dialog[open] .sheet');
  await sheet.getByRole('button', { name: 'Edit Food' }).click();
  await sheet.getByLabel('Name').fill('Meals');
  await page.locator('dialog[open] .sheet-foot').getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: 'Edit Meals' })).toBeVisible();
  // Delete is refused for a category that has been used.
  await sheet.getByRole('button', { name: 'Edit Transport' }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await expect(sheet.locator('.form-error')).toHaveText('This category has been used, so it can only be archived.');
  await page.locator('dialog[open] .sheet-foot').getByRole('button', { name: 'Back' }).click();
  // Archive Fun: it moves to Archived, with Restore.
  await sheet.getByRole('button', { name: 'Edit Fun' }).click();
  await sheet.getByRole('button', { name: 'Archive' }).click();
  await expect(sheet.getByRole('button', { name: 'Restore Fun' })).toBeVisible();
  await page.keyboard.press('Escape');
  await settle(page);

  const s = await saved(page);
  expect(s.categories.find((c) => c.id === 'food').name).toBe('Meals');
  expect(s.categories.find((c) => c.id === 'fun').archived).toBe(true);
  expect(s.budgets.map((b) => b.categoryId)).toEqual(['food', 'transport']);
  await page.getByRole('link', { name: 'Budgets' }).click();
  await expect(page.locator('button.bar-row', { hasText: 'Meals' })).toHaveText(/MealsHK\$653(\.00)? \/ 1,200/);
  // Fun is gone from the Spend sheet's category menu.
  await page.getByRole('link', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('dialog[open] .menu-btn').click();
  await expect(page.getByRole('option', { name: 'Meals' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Fun' })).toHaveCount(0);
});

test('categories: drag a grip to reorder', async ({ page }) => {
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await settle(page, 500);
  const grip = page.getByRole('button', { name: 'Reorder Other' });
  const to = page.getByRole('button', { name: 'Reorder Food' });
  const a = await grip.boundingBox();
  const b = await to.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + ((b.y - a.y - 10) * i) / 8);
  await page.mouse.up();
  await settle(page, 300);
  const s = await saved(page);
  expect(s.categories.filter((c) => c.type === 'out').map((c) => c.id)).toEqual(['other', 'food', 'transport', 'shopping', 'fun', 'school', 'phone']);
});

/* ---------- Search (§5) ---------- */

test('search: name, note, category and amount, with the filters; the clear button empties it', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const input = page.getByRole('searchbox', { name: 'Search activity' });
  const names = () => page.locator('section[data-page=activity] .feed .row-name').allTextContents();
  await input.fill('grandma');
  await expect.poll(names).toEqual(['Birthday money']);
  await input.fill('48');
  for (const fig of await page.locator('section[data-page=activity] .feed .row-figure').allTextContents()) expect(fig).toBe('−HK$48.00');
  await input.fill('transport');
  for (const n of new Set(await names())) expect(['MTR', 'Minibus']).toContain(n);
  // With the Income filter on, a spend search finds nothing.
  await input.fill('MTR');
  await page.locator('#dock').getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Income', exact: true }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('section[data-page=activity] .nothing')).toHaveText('Nothing matches “MTR”.');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(input).toHaveValue('');
  await expect(page.locator('section[data-page=activity] .feed .row').first()).toBeVisible();
});

/* ---------- Money owed (§6) ---------- */

test('owed: a split spend, a part repayment and what you owe, with exact cents', async ({ page }) => {
  await boot(page);
  await page.getByRole('link', { name: 'Activity' }).click();
  const moneyIn = await page.locator('section[data-page=activity] .summary .row', { hasText: 'Money in' }).textContent();
  await page.getByRole('link', { name: 'Home' }).click();
  // Dim sum for 4: HK$300.
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('.amount-field input').fill('300');
  await sheet.getByLabel('Name').fill('Dim sum');
  await sheet.getByLabel('Split with others').check();
  await sheet.getByRole('button', { name: 'One more person' }).click();
  await sheet.getByRole('button', { name: 'One more person' }).click();
  await expect(sheet.locator('.split-line')).toHaveText('You pay HK$75.00. HK$225.00 is owed to you.');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  await expect(totalText(page)).toHaveText('HK$4,093.60');
  await expect(hero(page)).toHaveText('HK$2,293.60');
  const owedRow = page.locator('section[data-page=home] .glance', { hasText: 'Owed to you' });
  await expect(owedRow).toHaveText('Owed to youHK$225.00');
  let s = await saved(page);
  expect(s.entries.find((e) => e.name === 'Dim sum')).toMatchObject({ amount: 30000, share: 7500 });

  // Part paid back: HK$100. The rest stays owed; Total goes up; it isn't income.
  await owedRow.getByRole('button').click();
  await expect(page.locator('#page-title')).toHaveText('Money owed');
  await page.locator('section[data-page=owed] button.row', { hasText: 'Dim sum (split)' }).click();
  await page.locator('dialog[open] .amount-field input').fill('100');
  await page.locator('dialog[open]').getByRole('button', { name: 'Mark repaid' }).click();
  await settle(page);
  await expect(page.locator('section[data-page=owed] button.row', { hasText: 'Dim sum (split)' })).toHaveText('Dim sum (split)HK$125.00');
  // I owe Mum HK$45.20: not part of either balance until it's paid.
  await page.locator('#dock').getByRole('button', { name: 'I owe someone' }).click();
  await page.locator('dialog[open]').getByLabel('Who', { exact: true }).fill('Mum');
  await page.locator('dialog[open] .amount-field input').fill('45.20');
  await page.locator('dialog[open]').getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page);
  await expect(page.locator('section[data-page=owed] button.row', { hasText: 'Mum' })).toHaveText('MumHK$45.20');
  await page.locator('#dock').getByRole('button', { name: 'Done' }).click();
  await expect(totalText(page)).toHaveText('HK$4,193.60');
  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.locator('section[data-page=activity] .summary .row', { hasText: 'Money in' })).toHaveText(moneyIn);

  s = await saved(page);
  expect(s.owed).toHaveLength(2);
  expect(s.entries.filter((e) => e.owedId)).toEqual([expect.objectContaining({ type: 'in', amount: 10000, categoryId: 'owed' })]);
});

/* ---------- This month (§7) ---------- */

test('the This month meter tops Budgets too', async ({ page }) => {
  await boot(page, { route: 'budgets' });
  await expect(page.locator('section[data-page=budgets] .summary .meter')).toHaveText('This month44% usedResets in 21 days · HK$50 a day within limits');
  const s = stateFor();
  s.budgets = [{ categoryId: 'food', limit: 50000 }];
  await page.evaluate(([k, t]) => localStorage.setItem(k, t), ['budgetbird.state.v1', JSON.stringify(s)]);
  await page.reload();
  // Only Food has a limit, so only Food counts: HK$653 against HK$500 is over by HK$153, full
  // bar in the money-out colour. Spending with no limit never turns the meter red.
  await expect(page.locator('section[data-page=budgets] .summary .meter')).toHaveText('This month130% usedHK$153 over · Resets in 21 days');
  await expect(page.locator('section[data-page=budgets] .meter .bar')).toHaveClass(/over/);
});

/* ---------- Back up now (§8) ---------- */

const mockShare = (page, mode = 'share') =>
  page.addInitScript((mode) => {
    window.__shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => Array.isArray(d?.files) });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d) => {
        if (mode === 'cancel') throw new DOMException('Share cancelled', 'AbortError');
        window.__shared.push(d.files.map((f) => f.name));
      },
    });
  }, mode);

test('Back up now: the share sheet takes the file, and the time is kept; the button says Backed up', async ({ page }) => {
  await mockShare(page);
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.locator('section[data-page=settings] [data-backup]')).toHaveText('Backed up');
  expect(await page.evaluate(() => window.__shared)).toEqual([['budget-bird-backup-2026-12-11.json']]);
  expect((await saved(page)).ui.lastBackupAt).toBe(at('10:00:00').getTime());
  await expect(page.locator('.toast')).toContainText('Backed up.');
});

test('Back up now: cancelling the share sheet records nothing', async ({ page }) => {
  await mockShare(page, 'cancel');
  await boot(page, { route: 'settings' });
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.getByRole('button', { name: 'Back up now' }).click();
  await settle(page, 400);
  expect((await saved(page)).ui.lastBackupAt).toBeNull();
  expect(downloaded).toBe(false);
});

test('backup reminder on Home: anything entered and never backed up, or 14+ days; a tap backs up', async ({ page }) => {
  await mockShare(page);
  await boot(page);
  // The first of Home's figures, in bold (Max approved the new Home, 2026-12-16).
  const row = page.locator('section[data-page=home] .glance.urgent', { hasText: 'Last backup' });
  await expect(row).toHaveText('Last backupNever');
  await expect(page.locator('section[data-page=home] .glance').first()).toHaveText('Last backupNever');
  await expect(row.getByRole('button', { name: 'Back up your data. Never backed up' })).toBeVisible();
  await row.getByRole('button').click();
  await expect(row).toHaveCount(0);
  expect(await page.evaluate(() => window.__shared.length)).toBe(1);
  for (const [days, shown] of [[13, false], [14, true]]) {
    const s = stateFor();
    s.ui.lastBackupAt = new Date(`2026-11-${String(11 + 30 - days).padStart(2, '0')}T09:00:00`).getTime();
    await page.evaluate(([k, t]) => localStorage.setItem(k, t), ['budgetbird.state.v1', JSON.stringify(s)]);
    await page.reload();
    await settle(page, 400);
    await expect(row).toHaveCount(shown ? 1 : 0);
    if (shown) await expect(row).toHaveText('Last backup14 days ago');
  }
});

/* ---------- Fix my balance (§9) ---------- */

test('fix my balance: +HK$37.50 and −HK$12.20 to the cent; the same total saves nothing', async ({ page }) => {
  await boot(page);
  const count = async () => (await saved(page)).entries.length;
  const n = await count();
  await totalBtn(page).click();
  const input = page.locator('dialog[open] .amount-field input');
  await expect(input).toHaveValue('4393.60');
  await input.fill('4431.10');
  // "Fixed" shows only while the sheet closes, so note it the moment it appears.
  await page.evaluate(() => {
    window.__fixed = false;
    new MutationObserver(() => {
      if ([...document.querySelectorAll('.sheet-foot .btn.primary')].some((b) => b.textContent.includes('Fixed'))) window.__fixed = true;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => page.evaluate(() => window.__fixed)).toBe(true);
  await settle(page);
  await expect(totalText(page)).toHaveText('HK$4,431.10');
  await totalBtn(page).click();
  await page.locator('dialog[open] .amount-field input').fill('4418.90');
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
  await settle(page);
  await expect(totalText(page)).toHaveText('HK$4,418.90');
  await expect(hero(page)).toHaveText('HK$2,618.90');
  const s = await saved(page);
  expect(s.entries.slice(-2).map(({ type, amount, categoryId, name }) => ({ type, amount, categoryId, name }))).toEqual([
    { type: 'in', amount: 3750, categoryId: 'adjust', name: 'Balance adjustment' },
    { type: 'out', amount: 1220, categoryId: 'adjust', name: 'Balance adjustment' },
  ]);
  // Unchanged: the sheet just closes.
  await totalBtn(page).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
  await settle(page);
  expect(await count()).toBe(n + 2);
  // In Activity it reads in the text colour, and Money out is unchanged.
  await page.getByRole('link', { name: 'Activity' }).click();
  const fix = page.locator('section[data-page=activity] .feed button.row', { hasText: 'Balance adjustment' }).first();
  await expect(fix.locator('.row-figure')).not.toHaveClass(/\b(in|out)\b/);
  await expect(page.locator('section[data-page=activity] .summary .row', { hasText: 'Money out' })).toHaveText('Money out−HK$842.20');
});

/* ---------- The icon badge (§10), with a mock Badging API ---------- */

const mockBadge = (page, permission) =>
  page.addInitScript((permission) => {
    window.__badge = [];
    navigator.setAppBadge = async (n) => window.__badge.push(n);
    navigator.clearAppBadge = async () => window.__badge.push(0);
    window.Notification = { permission: 'default', requestPermission: async () => permission };
  }, permission);

test('badge: the count of bills overdue or due within 3 days, cleared at 0', async ({ page }) => {
  await mockBadge(page, 'granted');
  const s = stateFor();
  s.bills.push({ id: 'b3', name: 'Gym', amount: 5000, categoryId: 'fun', start: '2026-12-13', every: { unit: 'month', n: 1 }, skipped: [] });
  await boot(page, { state: s, route: 'settings' });
  await page.getByRole('switch', { name: 'Icon badge' }).click();
  await expect(page.getByRole('switch', { name: 'Icon badge' })).toBeChecked();
  await expect.poll(() => page.evaluate(() => window.__badge.at(-1))).toBe(1);
  await page.getByRole('link', { name: 'Budgets' }).click();
  await page.locator('section[data-page=budgets] button.row', { hasText: 'Gym' }).first().click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Mark as paid' }).click();
  await settle(page);
  await expect.poll(() => page.evaluate(() => window.__badge.at(-1))).toBe(0);
});

test('badge: refused permission turns the switch back off with how to allow it', async ({ page }) => {
  await mockBadge(page, 'denied');
  await boot(page, { route: 'settings' });
  const sw = page.getByRole('switch', { name: 'Icon badge' });
  await sw.click();
  await expect(sw).not.toBeChecked();
  await expect(page.locator('section[data-page=settings]')).toContainText('Allow notifications for Budget Bird in iPhone Settings.');
  expect((await saved(page)).settings.badge).not.toBe(true);
});

/* ---------- Get started moves (pages turn, the bubble types, the bird changes places) ---------- */

/** Every Web Animation started: what its keyframes touch, how long, and on what. */
const recordAnimations = (page) =>
  page.addInitScript(() => {
    window.__anims = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      const props = new Set();
      for (const f of frames) for (const k of Object.keys(f)) if (!['offset', 'easing', 'composite'].includes(k)) props.add(k);
      window.__anims.push({ props: [...props], duration: opts?.duration ?? 0, cls: String(this.className), transforms: frames.map((f) => f.transform ?? '') });
      return animate.call(this, frames, opts);
    };
  });

test('Get started moves: the page slides, the bubble types, the bird shrinks as it changes places', async ({ page }) => {
  await recordAnimations(page);
  await boot(page, { data: 'none' });
  const s = setup(page);
  await s.getByRole('button', { name: 'Start' }).click();
  await s.getByRole('button', { name: 'Next' }).click(); // the currency, as it is
  // Screen readers get the words at once; on screen they type out, a character at a time.
  const words = 'How much money do you have right now?';
  await expect(s.locator('.bubble-text')).toHaveText(words);
  const typing = await s.locator('.bubble-type').evaluate((el) => [...el.children].map((c) => ({ c: c.textContent, delay: c.getAnimations()[0]?.effect.getTiming().delay ?? -1 })));
  expect(typing.map((t) => t.c).join('')).toBe(words);
  const delays = typing.map((t) => t.delay);
  for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  // Each character follows the last by MS.type, or MS.typeComma / MS.typeStop at a pause; Max asked
  // for it faster (2026-12-15), so this line types in under a second.
  const MS = await page.evaluate(() => import('./js/motion.js').then((m) => ({ ...m.MS })));
  const chars = [...words];
  let spread = 0;
  for (let i = 0; i < chars.length - 1; i++) {
    const end = /\s/.test(chars[i + 1]);
    spread += end && /[.?!]/.test(chars[i]) ? MS.typeStop : end && /[,;:]/.test(chars[i]) ? MS.typeComma : MS.type;
  }
  expect(delays.at(-1) - delays[0]).toBe(spread);
  expect(spread).toBeLessThan(1000);
  // The last page slides out to the left as the new one slides in from the right.
  const list = await page.evaluate(() => window.__anims);
  expect(list.some((a) => a.cls === 'setup-body' && a.transforms[0].includes('translateX(36%)'))).toBe(true);
  expect(list.some((a) => a.cls === 'setup-body' && a.transforms.at(-1).includes('translateX(-36%)'))).toBe(true);
  await expect(page.locator('.setup-ghost')).toHaveCount(0);
  // From the middle of the screen to the top: the bird shrinks on the way.
  const bird = list.find((a) => a.cls === 'setup-bird');
  const scales = bird.transforms.map((t) => Number(/scale\(([\d.]+)/.exec(t)?.[1] ?? 1));
  expect(Math.min(...scales)).toBeLessThan(0.7);
  expect(bird.duration).toBeGreaterThan(500);
  // Every motion is transform and opacity only.
  for (const a of list) for (const p of a.props) expect(['transform', 'opacity']).toContain(p);
  // Going on through the tour keeps the bird where it is: no second trip.
  const trips = () => page.evaluate(() => window.__anims.filter((a) => a.cls === 'setup-bird' && a.transforms.length === 4).length);
  for (let i = 0; i < 5; i++) await s.getByRole('button', { name: 'Skip' }).click();
  expect(await trips()).toBe(2); // back to the middle for the tour
  await s.getByRole('button', { name: 'Next' }).click();
  expect(await trips()).toBe(2);
});

test('Reduce Motion: Get started only fades, quickly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordAnimations(page);
  await boot(page, { data: 'none' });
  const s = setup(page);
  await s.getByRole('button', { name: 'Start' }).click();
  await s.getByRole('button', { name: 'Next' }).click();
  await s.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.setup-ghost')).toHaveCount(0);
  const list = await page.evaluate(() => window.__anims);
  expect(list.length).toBeGreaterThan(0);
  for (const a of list) {
    expect(a.props, a.cls).toEqual(['opacity']);
    expect(a.duration, a.cls).toBeLessThanOrEqual(150);
  }
  await expect(s.locator('.bubble-type')).toHaveText('Which currency do you use?');
});
