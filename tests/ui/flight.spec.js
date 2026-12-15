// The bird flies when money moves (UPDATE-BUDGET-BIRD.md §6): after the sheet closes, from the
// press, for at most 1.1s, with the count and sound on the coin's frame. One bird: a new flight
// redirects it. Never with Reduce Motion or Bird flights off, and it never takes a tap.
import { test, expect } from '@playwright/test';
import { boot, settle, stateFor, saved, openSettings, openSpend, presetChip } from './boot.js';

/** Record every frame for `ms`: where the bird is, what Available to spend says, open sheets. */
function record(page, ms = 2000) {
  return page.evaluate((ms) => {
    window.__frames = [];
    window.__done = false;
    const t0 = performance.now();
    const loop = () => {
      const birds = document.querySelectorAll('.flight-bird');
      const el = birds[0];
      const open = !!el && (el.matches(':popover-open') || (!el.popover && !el.hidden));
      const r = open ? el.getBoundingClientRect() : null;
      window.__frames.push({
        t: performance.now() - t0,
        open,
        x: r ? r.left + r.width / 2 : null,
        y: r ? r.top + r.height / 2 : null,
        kind: el?.dataset.kind || null,
        coin: !!el?.dataset.coin,
        hero: document.querySelector('section[data-page=home] .hero-figure')?.textContent ?? null,
        sheets: document.querySelectorAll('dialog[open]').length,
        birds: birds.length,
      });
      if (performance.now() - t0 < ms) requestAnimationFrame(loop);
      else window.__done = true;
    };
    requestAnimationFrame(loop);
  }, ms);
}
async function frames(page) {
  await page.waitForFunction(() => window.__done, null, { timeout: 10000 });
  return page.evaluate(() => window.__frames);
}
const span = (fr) => {
  const open = fr.filter((f) => f.open);
  return { open, first: open[0], last: open.at(-1), ms: open.length ? open.at(-1).t - open[0].t : 0 };
};
const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

test('a quick spend chip sends the bird once the sheet has closed: the count waits for the coin, and it is gone within 1.1s', async ({ page }) => {
  await boot(page);
  const hero = page.locator('.hero-figure');
  const before = await hero.textContent();
  await openSpend(page);
  const chip = presetChip(page, 'Canteen lunch');
  const from = center(await chip.boundingBox());
  await record(page, 2400);
  await chip.click();
  const fr = await frames(page);
  const { open, first, ms } = span(fr);
  expect(first.sheets).toBe(0);
  expect(open.length).toBeGreaterThan(15);
  expect(ms).toBeLessThanOrEqual(1100);
  // It takes off from the button pressed.
  expect(Math.hypot(first.x - from.x, first.y - from.y)).toBeLessThan(24);
  // The count starts only once the coin is picked up, over Available to spend.
  const coinAt = fr.findIndex((f) => f.coin);
  expect(coinAt).toBeGreaterThan(fr.indexOf(first));
  for (const f of fr.slice(0, coinAt)) expect(f.hero).toBe(before);
  expect(fr.at(-1).hero).not.toBe(before);
  const box = await hero.boundingBox();
  expect(fr[coinAt].x).toBeGreaterThan(box.x);
  expect(fr[coinAt].x).toBeLessThan(box.x + box.width);
  expect(fr[coinAt].y).toBeLessThan(box.y + box.height);
  // It leaves: the last frames are at or past an edge of the screen.
  const end = span(fr).last;
  expect(end.x < 28 || end.x > 390 - 28 || end.y < 28).toBe(true);
});

test('spending saved in the sheet: the bird starts only once the sheet has closed, from Add', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.locator('.amount-field input').fill('12');
  await settle(page, 600); // the sheet has finished sliding up
  const add = page.locator('.sheet-foot').getByRole('button', { name: 'Add' });
  const from = center(await add.boundingBox());
  await record(page, 2400);
  await add.click();
  const { first, ms } = span(await frames(page));
  expect(first.sheets).toBe(0);
  expect(Math.hypot(first.x - from.x, first.y - from.y)).toBeLessThan(24);
  expect(ms).toBeLessThanOrEqual(1100);
});

test('income flies in from the nearer edge of the screen', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Income', exact: true }).click();
  await page.locator('.amount-field input').fill('50');
  await record(page, 2400);
  await page.locator('.sheet-foot').getByRole('button', { name: 'Add' }).click();
  const fr = await frames(page);
  const { first, ms } = span(fr);
  expect(first.kind).toBe('in');
  expect(first.x).toBeGreaterThan(390); // Add is on the right, so in from the right
  expect(ms).toBeLessThanOrEqual(1100);
  expect(fr.findIndex((f) => f.coin)).toBeGreaterThan(0);
});

test('a second tap mid-flight redirects the one bird without a jump, and both amounts count', async ({ page }) => {
  // Two goal moves from one sheet (it stays open), the second while the first bird is in the air.
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  const sheet = page.locator('dialog[open] .sheet');
  await sheet.getByRole('button', { name: 'Put money in' }).click();
  await sheet.locator('.amount-field input').fill('100');
  await record(page, 2400);
  await sheet.locator('.sheet-foot').getByRole('button', { name: 'Put in' }).click();
  await page.waitForTimeout(150);
  await sheet.getByRole('button', { name: 'Put money in' }).click();
  await sheet.locator('.amount-field input').fill('50');
  await sheet.locator('.sheet-foot').getByRole('button', { name: 'Put in' }).click();
  const fr = await frames(page);
  expect(Math.max(...fr.map((f) => f.birds))).toBeLessThanOrEqual(1);
  const { open } = span(fr);
  // One continuous flight: no frame without the bird between its first and last.
  const i0 = fr.indexOf(open[0]);
  const i1 = fr.indexOf(open.at(-1));
  expect(fr.slice(i0, i1 + 1).every((f) => f.open)).toBe(true);
  for (let i = 1; i < open.length; i++) {
    const step = Math.hypot(open[i].x - open[i - 1].x, open[i].y - open[i - 1].y);
    expect(step).toBeLessThan(80);
  }
  await expect(sheet.locator('.bar-row').first()).toContainText('HK$450 / 1,200');
});

test('the bird never takes a tap', async ({ page }) => {
  await boot(page);
  await openSpend(page);
  await presetChip(page, 'Canteen lunch').click();
  const bird = page.locator('.flight-bird');
  await expect(bird).toBeVisible();
  const r = await page.evaluate(() => {
    const el = document.querySelector('.flight-bird');
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { pe: getComputedStyle(el).pointerEvents, inside: el.contains(hit), hidden: el.getAttribute('aria-hidden') };
  });
  expect(r).toEqual({ pe: 'none', inside: false, hidden: 'true' });
});

test('no flight with Reduce Motion: the figure changes at once and fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await openSpend(page);
  await record(page, 1200);
  await presetChip(page, 'Canteen lunch').click();
  const fr = await frames(page);
  expect(fr.some((f) => f.open)).toBe(false);
  expect(fr.at(-1).hero).toBe('HK$2,545.60');
});

test('Bird flights is on by default, and off means no flight', async ({ page }) => {
  await boot(page, { route: 'home' });
  await openSettings(page);
  const sw = page.getByRole('switch', { name: 'Bird flights' });
  await expect(sw).toBeChecked();
  await sw.click();
  expect((await saved(page)).settings.flights).toBe(false);
  await page.getByRole('link', { name: 'Home' }).click();
  await openSpend(page);
  await record(page, 1200);
  await presetChip(page, 'Canteen lunch').click();
  const fr = await frames(page);
  expect(fr.some((f) => f.open)).toBe(false);
  expect(fr.at(-1).hero).toBe('HK$2,545.60');
});

test('a save from before the bird flew has no Bird flights setting, and the bird flies', async ({ page }) => {
  const state = stateFor();
  delete state.settings.flights;
  await boot(page, { state });
  await openSpend(page);
  await presetChip(page, 'Canteen lunch').click();
  await expect(page.locator('.flight-bird')).toBeVisible();
});

test('money put into a goal flies from Put in to the goal’s bar, and the sheet stays open', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  const sheet = page.locator('dialog[open] .sheet');
  await sheet.getByRole('button', { name: 'Put money in' }).click();
  await sheet.locator('.amount-field input').fill('100');
  const putIn = sheet.locator('.sheet-foot').getByRole('button', { name: 'Put in' });
  const from = center(await putIn.boundingBox());
  await record(page, 2200);
  await putIn.click();
  const fr = await frames(page);
  const { first, ms } = span(fr);
  expect(first.kind).toBe('goal-in');
  expect(first.sheets).toBe(1);
  expect(Math.hypot(first.x - from.x, first.y - from.y)).toBeLessThan(24);
  expect(ms).toBeLessThanOrEqual(1100);
  const bar = await page.locator('dialog[open] .bar.goal').boundingBox();
  const coin = fr.find((f) => f.coin);
  // The bird's centre is just above the bar when the coin drops in.
  expect(coin.x).toBeGreaterThan(bar.x);
  expect(coin.x).toBeLessThan(bar.x + bar.width);
  expect(bar.y - coin.y).toBeGreaterThan(0);
  expect(bar.y - coin.y).toBeLessThan(40);
  await expect(sheet.locator('.bar-row').first()).toContainText('HK$400 / 1,200');
});

test('money taken out of a goal: the bird picks the coin up at the bar', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  const sheet = page.locator('dialog[open] .sheet');
  await sheet.getByRole('button', { name: 'Take money out' }).click();
  await sheet.locator('.amount-field input').fill('50');
  await record(page, 2000);
  await sheet.locator('.sheet-foot').getByRole('button', { name: 'Take out' }).click();
  const fr = await frames(page);
  expect(span(fr).first.kind).toBe('goal-out');
  expect(span(fr).ms).toBeLessThanOrEqual(1100);
  expect(fr.some((f) => f.coin)).toBe(true);
});

test('a goal reached: one loop, a 600ms stop on the goal, and gone within 1.1s of flying', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
  const sheet = page.locator('dialog[open] .sheet');
  await sheet.getByRole('button', { name: 'Put money in' }).click();
  await sheet.locator('.amount-field input').fill('900');
  await record(page, 2600);
  await sheet.locator('.sheet-foot').getByRole('button', { name: 'Put in' }).click();
  const fr = await frames(page);
  const { open, first, ms } = span(fr);
  expect(first.kind).toBe('reached');
  expect(ms).toBeLessThanOrEqual(1100 + 600);
  // The loop: it goes back on itself (left of where it started, then right of it).
  const xs = open.slice(0, 30).map((f) => f.x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(40);
  // The stop: about 600ms within a couple of pixels.
  let still = 0;
  let best = 0;
  for (let i = 1; i < open.length; i++) {
    const near = Math.hypot(open[i].x - open[i - 1].x, open[i].y - open[i - 1].y) < 1;
    still = near ? still + (open[i].t - open[i - 1].t) : 0;
    best = Math.max(best, still);
  }
  expect(best).toBeGreaterThan(450);
});

test('a bill paid where Available to spend isn’t on screen: a gentle arc across instead', async ({ page }) => {
  await boot(page, { route: 'insights' });
  await page.locator('#dock').getByRole('button', { name: 'Due', exact: true }).click();
  await page.locator('button.row', { hasText: 'Phone plan' }).first().click();
  await record(page, 2400);
  await page.getByRole('button', { name: 'Mark as paid' }).click();
  const fr = await frames(page);
  const { open, first, last, ms } = span(fr);
  expect(first.sheets).toBe(0);
  expect(first.kind).toBe('out');
  expect(ms).toBeLessThanOrEqual(1100);
  // Up to the top of the arc, then off the far edge.
  expect(Math.min(...open.map((f) => f.y))).toBeLessThan(first.y - 120);
  expect(last.x < 28 || last.x > 390 - 28).toBe(true);
  expect(Math.sign(last.x - 195)).toBe(-Math.sign(first.x - 195));
});

test('edits and deletes never send the bird', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await page.locator('.feed button.row').first().click();
  await page.locator('.amount-field input').fill('24');
  await record(page, 1400);
  await page.locator('.sheet-foot').getByRole('button', { name: 'Save' }).click();
  expect((await frames(page)).some((f) => f.open)).toBe(false);
});

test('smooth with the CPU slowed 4×: no frame over 32ms while the bird flies', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CPU throttling exists only in Chromium');
  await boot(page);
  await settle(page, 600);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Warm up: one flight first, so this measures flying, not first-use costs like font shaping.
  await openSpend(page);
  await presetChip(page, 'MTR').click();
  await page.waitForTimeout(2000);
  await openSpend(page);
  await settle(page, 600);
  await record(page, 3200);
  await presetChip(page, 'Canteen lunch').click();
  const fr = await frames(page);
  const { open } = span(fr);
  expect(open.length).toBeGreaterThan(10);
  const gaps = open.slice(1).map((f, i) => f.t - open[i].t);
  expect(Math.max(...gaps)).toBeLessThanOrEqual(32);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});
