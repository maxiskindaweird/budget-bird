// The side margins. At 390×844 nothing a person reads or types into crosses the 20px gutter:
// on every page, every Insights view, and every step of Get started. Exceptions are on purpose:
// bar fills slide inside their clipped capsule, a text button's tap area reaches past its words,
// and a row's trailing icon hangs 4px out so its stroke lines up with the text edge.
import { test, expect } from '@playwright/test';
import { boot, settle } from './boot.js';

const PAGES = ['home', 'activity', 'budgets', 'goals', 'insights', 'settings'];
const VIEWS = ['Trends', 'Due', 'Habits'];

/** Elements inside `scope` whose box leaves the gutter, as "tag.class [left–right]". */
function crossings(page, scope) {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope);
    const W = document.documentElement.clientWidth;
    const out = [];
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('svg, .bar-fill, .col-fill, .tabs, .preset-slot, .text-btn, .visually-hidden')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0) continue;
      if (r.left <= 0.5 && r.right >= W - 0.5) continue; // a full-width band (page, list, rule)
      if (r.left < 19.5 || r.right > W - 19.5) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} [${Math.round(r.left)}–${Math.round(r.right)}]`);
    }
    return out;
  }, scope);
}

test.beforeEach(async ({ page }) => page.setViewportSize({ width: 390, height: 844 }));

for (const route of PAGES) {
  test(`nothing crosses the side margins: ${route}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, { route });
    await settle(page, 300);
    const scope = `section[data-page=${route}]`;
    expect(await crossings(page, scope)).toEqual([]);
    if (route !== 'insights') return;
    for (const view of VIEWS) {
      await page.getByRole('button', { name: view, exact: true }).click();
      await settle(page, 300);
      expect(await crossings(page, scope), view).toEqual([]);
    }
  });
}

// Replayed from Settings over the sample data: HK$ is a wide symbol, and limits that already have
// a value show their clear button, which is the widest a field gets.
test('nothing crosses the side margins in any step of Get started', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, { route: 'settings' });
  await page.getByRole('button', { name: 'Get started' }).click();
  const setup = page.locator('.setup');
  for (let i = 0; i < 8; i++) {
    if (i) await setup.getByRole('button', { name: i === 1 ? 'Start' : 'Next', exact: true }).click();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    expect(await crossings(page, '.setup-body'), `step ${i + 1}`).toEqual([]);
  }
});
