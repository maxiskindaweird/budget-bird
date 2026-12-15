// Shared setup for UI tests: a fixed clock (11 Dec 2026, local time) and a save seeded
// once per tab, so reloads see what the app itself saved.
import { sampleState, emptyState } from '../fixtures/sample.js';
import { lastMonth, markReviewed } from '../../docs/js/logic/review.js';

export const TODAY = '2026-12-11';
export const KEY = 'budgetbird.state.v1';

/** The test save: the sample (or nothing), with November's review already seen. */
export function stateFor(data = 'sample', theme = 'budget-bird') {
  const s = data === 'empty' ? emptyState() : sampleState(TODAY);
  s.settings.theme = theme;
  s.ui.bannerDone = true;
  return reviewSeen(s);
}

/** A save whose last month's review has been seen, so it doesn't open over the page under test. */
export const reviewSeen = (s, today = TODAY) => markReviewed(s, lastMonth(s, today));

/**
 * Open the app at a route with a seeded save (or raw text, or nothing). The month that just
 * ended counts as reviewed unless `review` is true (MONTHLY-REVIEW.md: it opens by itself once).
 */
export async function boot(page, { data = 'sample', theme = 'budget-bird', route = 'home', raw, state, extra = {}, review = false } = {}) {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  const seeded = state ?? (data === 'none' ? null : stateFor(data, theme));
  const text = raw !== undefined ? raw : seeded === null ? null : JSON.stringify(review || !seeded.ui ? seeded : reviewSeen(seeded));
  await page.addInitScript(
    ([key, text, extra]) => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      if (text !== null) localStorage.setItem(key, text);
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    [KEY, text, extra],
  );
  await page.goto(`/budget-bird/#${route}`);
  // The loading screen goes first (it holds for MS.splashHold, then fades).
  await page.locator('#splash').waitFor({ state: 'detached' });
  await page.evaluate(() => document.fonts.ready);
}

export const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

/** Wait for springs to settle. */
export const settle = (page, ms = 700) => page.waitForTimeout(ms);

/** Quick spends are chips at the top of the Spend sheet: open it from Home's dock (Spend sits just
 *  above the tabs) and let it finish sliding up. */
export async function openSpend(page) {
  await page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('dialog[open] .sheet').waitFor();
  await settle(page, 600);
}
/** A quick spend's chip in the open sheet. */
export const presetChip = (page, name) => page.locator('dialog[open]').getByRole('button', { name: new RegExp(`^Log ${name}`) });

/** Settings opens from the row at the bottom of Home. */
export async function openSettings(page) {
  await page.getByRole('link', { name: 'Home' }).click();
  await page.locator('section[data-page=home]').getByRole('button', { name: 'Settings' }).click();
  await page.locator('#page-title', { hasText: 'Settings' }).waitFor();
}
export const doneSettings = (page) => page.locator('#dock').getByRole('button', { name: 'Done', exact: true }).click();
