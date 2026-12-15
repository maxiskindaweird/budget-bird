// Reduce Motion: every motion becomes a plain fade (no slides, no counting).
import { test, expect } from '@playwright/test';
import { boot, settle, openSpend, presetChip } from './boot.js';

async function sampleFrames(page, selector, frames = 12) {
  return page.evaluate(
    ([sel, n]) =>
      new Promise((resolve) => {
        const out = [];
        const tick = () => {
          const el = document.querySelector(sel);
          if (el) {
            const cs = getComputedStyle(el);
            out.push({ t: cs.transform, o: Number(cs.opacity) });
          }
          if (out.length >= n) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [selector, frames],
  );
}

test('with motion, the sheet slides up on the spring', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  const frames = await sampleFrames(page, '.sheet');
  expect(frames.some((f) => f.t !== 'none' && !/matrix\(1, 0, 0, 1, 0, 0\)/.test(f.t))).toBe(true);
});

test('Reduce Motion: sheets fade instead of sliding', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  const frames = await sampleFrames(page, '.sheet');
  for (const f of frames) expect(f.t === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(f.t)).toBe(true);
  expect(frames[0].o).toBeLessThan(1);
  await settle(page);
  expect(await page.locator('.sheet').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('Reduce Motion: the balance changes at once (with a fade), it does not count', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await openSpend(page);
  await presetChip(page, 'MTR').click();
  await expect(page.locator('.hero-figure')).toHaveText('HK$2,581.10', { timeout: 50 });
});

test('Reduce Motion: switching tabs fades without a slide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await page.getByRole('link', { name: 'Activity' }).click();
  const frames = await sampleFrames(page, 'section[data-page=activity]', 8);
  for (const f of frames) expect(f.t === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(f.t)).toBe(true);
  expect(Math.min(...frames.map((f) => f.o))).toBeLessThan(1);
});

test('with motion, the balance counts through in-between values', async ({ page }) => {
  await boot(page);
  await openSpend(page);
  await presetChip(page, 'Canteen lunch').click();
  const seen = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const vals = new Set();
        const el = document.querySelector('.hero-figure');
        // The sheet closes, the bird picks up the coin, then the count lands in about 400ms.
        const end = performance.now() + 2200;
        const tick = () => {
          vals.add(el.textContent);
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve([...vals]);
        };
        tick();
      }),
  );
  expect(seen.length).toBeGreaterThan(3);
  expect(seen[seen.length - 1]).toBe('HK$2,545.60');
});
