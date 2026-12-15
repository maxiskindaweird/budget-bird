// The loading screen: the bird and the name in the middle from the first paint, in the saved
// theme; it stays until the app is ready (at least MS.splashHold), takes taps until it fades,
// and what opens with the app waits for it.
import { test, expect } from '@playwright/test';
import { stateFor, KEY, TODAY } from './boot.js';
import { reviewState } from '../fixtures/review.js';

/** The app's timings, read from motion.js in the page. */
const timings = (page) => page.evaluate(() => import('./js/motion.js').then((m) => ({ ...m.MS })));

const open = async (page, state, theme) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  const s = state ?? stateFor('sample', theme);
  await page.addInitScript(([k, v]) => sessionStorage.getItem('seeded') || (sessionStorage.setItem('seeded', '1'), localStorage.setItem(k, v)), [KEY, JSON.stringify(s)]);
  await page.goto('/budget-bird/');
};

test('the bird and the name, in the middle, in the saved theme, from the first paint', async ({ page }) => {
  await open(page, null, 'harbour-night');
  const splash = page.locator('#splash');
  await expect(splash).toBeVisible();
  await expect(splash.locator('.splash-name')).toHaveText('Budget Bird');
  expect(await splash.locator('.splash-bird').evaluate((i) => i.complete && i.naturalWidth)).toBe(497);
  const look = await splash.evaluate((el) => {
    const bird = el.querySelector('.splash-bird').getBoundingClientRect();
    const name = el.querySelector('.splash-name').getBoundingClientRect();
    return { bg: getComputedStyle(el).backgroundColor, birdMid: bird.left + bird.width / 2, nameMid: name.left + name.width / 2, top: bird.top, bottom: name.bottom, z: getComputedStyle(el).zIndex };
  });
  expect(look.bg).toBe('rgb(14, 27, 31)');
  expect(Math.abs(look.birdMid - 195)).toBeLessThan(1);
  expect(Math.abs(look.nameMid - 195)).toBeLessThan(1);
  // A little above the middle of the 844px screen.
  const mid = (look.top + look.bottom) / 2;
  expect(mid).toBeLessThan(422);
  expect(mid).toBeGreaterThan(380);
  // It is in index.html itself, so it shows before any script has run.
  const html = await (await page.request.get('/budget-bird/index.html')).text();
  expect(html).toContain('<div class="splash" id="splash" aria-hidden="true">');
});

test('it fades on the compositor: the bird and name lift and dissolve first, the screen behind them', async ({ page }) => {
  await open(page);
  const MS = await timings(page);
  await page.waitForFunction(() => document.getElementById('splash')?.style.opacity === '0');
  const how = await page.locator('#splash').evaluate((el) => {
    const mark = el.querySelector('.splash-mark');
    return { fade: el.style.transition, lift: mark.style.transition, to: [mark.style.opacity, mark.style.transform], layers: [getComputedStyle(el).willChange, getComputedStyle(mark).willChange], taps: el.style.pointerEvents };
  });
  const curves = await page.evaluate(() => import('./js/motion.js').then((m) => [m.EASE_FADE, m.EASE_OUT]));
  expect(how).toEqual({ fade: `opacity ${MS.splashOut}ms ${curves[0]}`, lift: `opacity ${MS.splashMark}ms ${curves[0]}, transform ${MS.splashOut}ms ${curves[1]}`, to: ['0', 'scale(1.04)'], layers: ['opacity', 'transform, opacity'], taps: 'none' });
  expect(MS.splashMark).toBeLessThan(MS.splashOut);
});

test('it holds, takes taps while it is up, then fades away', async ({ page }) => {
  await open(page);
  const up = await page.evaluate(() => {
    const el = document.getElementById('splash');
    const r = el.getBoundingClientRect();
    return { hit: document.elementFromPoint(195, 800)?.closest('#splash') === el, full: r.width === 390 && r.height === 844 };
  });
  expect(up).toEqual({ hit: true, full: true });
  const MS = await timings(page);
  await page.locator('#splash').waitFor({ state: 'detached' });
  expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(MS.splashHold + MS.splashOut);
  await expect(page.locator('.hero-figure')).toBeVisible();
});

test('with Reduce Motion it goes in a short fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const MS = await timings(page);
  await page.waitForFunction(() => document.getElementById('splash')?.style.opacity === '0');
  const how = await page.locator('#splash').evaluate((el) => ({ fade: el.style.transition, mark: el.querySelector('.splash-mark').style.cssText }));
  expect(how).toEqual({ fade: expect.stringContaining(`${MS.quiet}ms`), mark: '' });
  await page.locator('#splash').waitFor({ state: 'detached' });
});

test('the monthly review waits for it, so it opens in view', async ({ page }) => {
  await open(page, reviewState({ over: true }));
  const early = await page.evaluate(() => ({ splash: Boolean(document.getElementById('splash')), review: Boolean(document.querySelector('.review')) }));
  expect(early).toEqual({ splash: true, review: false });
  await expect(page.locator('.review')).toBeVisible();
  await page.locator('#splash').waitFor({ state: 'detached' });
});

test('the 404 and privacy pages have no loading screen', async ({ page }) => {
  for (const path of ['privacy.html', 'nowhere']) {
    await page.goto(`/budget-bird/${path}`);
    await expect(page.locator('#splash')).toHaveCount(0);
  }
});

test('it never stays up for good: it goes if the app fails to start, or never loads', async ({ page }) => {
  // The page's fallback waits as long as MS.splashGiveUp.
  const MS = await (async () => {
    await page.goto('/budget-bird/privacy.html');
    return timings(page);
  })();
  const html = await (await page.request.get('/budget-bird/index.html')).text();
  expect(html).toContain(`}, ${MS.splashGiveUp});`);

  // start() throws (Home fails to draw): the loading screen still lifts.
  await page.route('**/js/pages/home.js', async (r) => {
    const body = await (await r.fetch()).text();
    await r.fulfill({ contentType: 'text/javascript', body: body.replace(/export function render\(/, 'export function render() { throw new Error("broken"); }\nfunction _render(') });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/budget-bird/');
  await page.locator('#splash').waitFor({ state: 'detached' });
  expect(errors).toContain('broken');
  await page.unroute('**/js/pages/home.js');

  // app.js never loads: the page's own fallback takes it away.
  await page.clock.install();
  await page.route('**/js/app.js', (r) => r.abort());
  await page.goto('/budget-bird/');
  await expect(page.locator('#splash')).toBeVisible();
  await page.clock.runFor(MS.splashGiveUp + 100);
  await expect(page.locator('#splash')).toHaveCount(0);
});
