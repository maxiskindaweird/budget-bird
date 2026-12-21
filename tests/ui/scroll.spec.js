// What Max saw on his iPhone (2026-12-17, a video of Budgets): the page had no give at its ends,
// so a flick jumped it to its end in one frame and stopped it dead; and every row a finger landed
// on to scroll turned grey. A page that scrolls now bounces under a header that stays put, and a
// row greys only once a finger rests on it.
import { test, expect } from '@playwright/test';
import { boot, settle, openSpend } from './boot.js';

const overscroll = (page) =>
  page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { x: cs.overscrollBehaviorX, y: cs.overscrollBehaviorY };
  });
const tall = (page) => page.evaluate(() => document.documentElement.scrollHeight > innerHeight);

test('a page that scrolls bounces up and down, never sideways; one that fits stays still', async ({ page }) => {
  await boot(page, { route: 'activity' });
  expect(await tall(page)).toBe(true);
  await expect.poll(() => overscroll(page)).toEqual({ x: 'none', y: 'auto' });

  await page.locator('.tab[data-page=home]').click();
  await settle(page);
  expect(await tall(page)).toBe(false);
  await expect.poll(() => overscroll(page)).toEqual({ x: 'none', y: 'none' });
});

test('a sheet over a page that scrolls holds the page still', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await expect.poll(() => overscroll(page)).toEqual({ x: 'none', y: 'auto' });
  await page.evaluate(() => document.documentElement.classList.add('sheet-open'));
  expect((await overscroll(page)).y).toBe('none');
  for (const flag of ['setup', 'review', 'locked']) {
    await page.evaluate((f) => {
      document.documentElement.classList.remove('sheet-open');
      document.documentElement.dataset[f] = '';
    }, flag);
    expect((await overscroll(page)).y, flag).toBe('none');
    await page.evaluate((f) => delete document.documentElement.dataset[f], flag);
  }
});

test('the header stays put as the page scrolls, and nothing starts under it', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const header = page.locator('.app-header');
  expect(await header.evaluate((h) => getComputedStyle(h).position)).toBe('fixed');
  const first = page.locator('section[data-page=activity] > *').first();
  const [hb, fb] = [await header.boundingBox(), await first.boundingBox()];
  expect(fb.y).toBeGreaterThanOrEqual(hb.y + hb.height - 0.5);
  await page.evaluate(() => scrollTo(0, 200));
  await settle(page, 100);
  expect((await header.boundingBox()).y).toBe(0);
});

/** Touch pointer events, as a finger makes them. */
const finger = (page, sel, steps) =>
  page.evaluate(
    async ([sel, steps]) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const seen = [];
      const send = (type, dy = 0) =>
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: at.x, clientY: at.y + dy }));
      for (const [type, arg] of steps) {
        if (type === 'wait') await new Promise((r) => setTimeout(r, arg));
        else if (type === 'look') seen.push(el.classList.contains('pressed'));
        else send(type, arg);
      }
      return seen;
    },
    [sel, steps],
  );

const ROW = 'section[data-page=activity] button.row';

test('a finger that lands on a row to scroll never greys it', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const seen = await finger(page, ROW, [
    ['pointerdown'],
    ['look'],
    ['wait', 40],
    ['pointermove', -14],
    ['wait', 200],
    ['look'],
    ['pointerup', -40],
    ['look'],
  ]);
  expect(seen).toEqual([false, false, false]);
});

test('a finger resting on a row greys it, and the page starting to scroll clears it', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const seen = await finger(page, ROW, [['pointerdown'], ['wait', 200], ['look'], ['pointercancel'], ['look']]);
  expect(seen).toEqual([true, false]);
});

test('a quick tap still greys the row, briefly', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const seen = await finger(page, ROW, [['pointerdown'], ['wait', 30], ['pointerup'], ['look'], ['wait', 300], ['look']]);
  expect(seen).toEqual([true, false]);
});

test('under a finger, :active never greys a row; .pressed does, in the press colour', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await page.evaluate(() => document.documentElement.classList.add('touch'));
  const row = page.locator(ROW).first();
  const bg = () => row.evaluate((r) => getComputedStyle(r).backgroundColor);
  const rest = await bg();
  await row.evaluate((r) => r.classList.add('pressed'));
  expect(await bg()).not.toBe(rest);
});

test('checking whether the page scrolls never makes the browser report a loop', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await boot(page);
  for (const route of ['Activity', 'Budgets', 'Goals', 'Insights', 'Home']) {
    await page.getByRole('link', { name: route }).click();
    await settle(page, 300);
  }
  await openSpend(page);
  expect(errors).toEqual([]);
});
