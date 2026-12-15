// Thumb reach (UPDATE-BUDGET-BIRD.md §5). At 390×844 and 430×932, scrolled to the top, nothing
// tappable overlaps the top 25% of the screen: on every page (sample data and empty), on the
// damaged-save screen, and in every open sheet. Sheets are at most 70% of the screen tall.
// Buttons and links keep a 44×44px tap area. Reduce Motion is on, so everything is at rest.
// FEATURES-2.md makes two figures on Home tappable: the balance (hide amounts) and Total (fix my
// balance). They are where they are because they are the figures, so they are exempt. So is the
// Settings gear at the top right of Home: Max chose it over a row at the bottom (2026-12-16).
import { test, expect } from '@playwright/test';
import { boot, settle } from './boot.js';

const SIZES = [
  [390, 844],
  [430, 932],
];
const TAPPABLE = 'button, a[href], input:not([type=hidden]), select, textarea, label.chip, [role=button], [tabindex]:not([tabindex="-1"])';

/** Every visible control in scope, with its box grown to the 44px it can be tapped across. */
function controls(page, scope = 'body') {
  return page.evaluate(
    ([sel, scope]) => {
      const out = [];
      for (const el of document.querySelector(scope).querySelectorAll(sel)) {
        if (el.matches('.skip, button.hero-figure, .figure-btn, #settings-btn') || el.closest('[hidden], .sheet-scrim')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const pad = Math.max(0, (44 - r.height) / 2);
        out.push({
          name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40),
          tag: el.tagName.toLowerCase(),
          chipLike: el.matches('.chip, .segmented button'),
          top: r.top - pad,
          bottom: r.bottom + pad,
          width: r.width,
          height: r.height,
        });
      }
      return out;
    },
    [TAPPABLE, scope],
  );
}

async function topQuarter(page, height, scope) {
  const limit = height * 0.25;
  return (await controls(page, scope)).filter((c) => c.top < limit && c.bottom > 0).map((c) => `${c.tag} "${c.name}" at ${Math.round(c.top)}px`);
}

/** Buttons and links are at least 44×44 (chips and segments reach 44 through their hit area). */
async function smallTargets(page, scope) {
  return (await controls(page, scope))
    .filter((c) => (c.tag === 'button' || c.tag === 'a') && !c.chipLike && (c.height < 44 || c.width < 44))
    .map((c) => `${c.tag} "${c.name}" ${Math.round(c.width)}×${Math.round(c.height)}`);
}

const dockButton = (p, name) => p.locator('#dock').getByRole('button', { name, exact: true }).click();
const filterTo = async (p, name) => {
  await p.locator('#dock').getByRole('button', { name: /^Filter/ }).click();
  await p.locator('.sheet').getByRole('button', { name, exact: true }).click();
};

const PAGES = [
  ['home', 'home'],
  ['activity', 'activity'],
  ['budgets', 'budgets'],
  ['goals', 'goals'],
  ['insights month', 'insights'],
  ['insights trends', 'insights', (p) => dockButton(p, 'Trends')],
  ['insights habits', 'insights', (p) => dockButton(p, 'Habits')],
  ['settings', 'settings'],
  ['money owed', 'owed'],
];

const SHEETS = [
  ['spend', 'home', (p) => p.getByRole('button', { name: 'Spend', exact: true }).click()],
  ['income', 'home', (p) => p.getByRole('button', { name: 'Income', exact: true }).click()],
  ['edit entry', 'activity', (p) => p.locator('.feed button.row').first().click()],
  ['filter', 'activity', (p) => p.locator('#dock').getByRole('button', { name: /^Filter/ }).click()],
  ['filter, spending', 'activity', (p) => filterTo(p, 'Spending')],
  ['goal move', 'activity', async (p) => {
    await filterTo(p, 'Goals');
    await p.locator('.sheet').getByRole('button', { name: 'Done' }).click();
    await settle(p, 400);
    await p.locator('.feed button.row').first().click();
  }],
  ['goal', 'goals', (p) => p.locator('button.bar-row', { hasText: 'Emergency fund' }).click()],
  ['goal, put in', 'goals', async (p) => {
    await p.locator('button.bar-row', { hasText: 'Emergency fund' }).click();
    await p.locator('.sheet').getByRole('button', { name: 'Put money in' }).click();
  }],
  ['goal, take out', 'goals', async (p) => {
    await p.locator('button.bar-row', { hasText: 'Emergency fund' }).click();
    await p.locator('.sheet').getByRole('button', { name: 'Take money out' }).click();
  }],
  ['new goal', 'goals', (p) => p.getByRole('button', { name: 'New goal' }).click()],
  ['bill', 'budgets', (p) => p.locator('section[data-page=budgets] button.row', { hasText: 'Phone plan' }).first().click()],
  ['new bill', 'budgets', (p) => p.getByRole('button', { name: 'New bill' }).click()],
  ['limit', 'budgets', (p) => p.locator('button.bar-row', { hasText: 'Food' }).click()],
  ['fix my balance', 'home', (p) => p.getByRole('button', { name: /^Total .*Fix my balance$/ }).click()],
  ['spend, split', 'home', async (p) => {
    await p.getByRole('button', { name: 'Spend', exact: true }).click();
    await p.locator('dialog[open] .amount-field input').fill('300');
    await p.locator('dialog[open]').getByLabel('Split with others').check();
  }],
  ['categories', 'settings', (p) => p.getByRole('button', { name: 'Edit categories' }).click()],
  ['category, edit', 'settings', async (p) => {
    await p.getByRole('button', { name: 'Edit categories' }).click();
    await p.locator('.sheet').getByRole('button', { name: 'Edit Food' }).click();
  }],
  ['i owe someone', 'owed', (p) => p.locator('#dock').getByRole('button', { name: 'I owe someone' }).click()],
  ['reset', 'settings', (p) => p.getByRole('button', { name: 'Reset all data' }).click()],
  ['quick spends', 'settings', (p) => p.getByRole('button', { name: 'Edit quick spends' }).click()],
  ['quick spend, edit', 'settings', async (p) => {
    await p.getByRole('button', { name: 'Edit quick spends' }).click();
    await p.locator('.sheet').getByRole('button', { name: 'Edit MTR' }).click();
  }],
  ['bird check', 'home', async (p) => {
    await p.getByRole('button', { name: 'Spend', exact: true }).click();
    await p.locator('dialog[open] .amount-field input').fill('600');
    await p.locator('dialog[open] .sheet-foot .btn.primary').click();
    await p.locator('dialog.bird-check[data-shown]').waitFor();
  }],
];

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const [w, hgt] of SIZES) {
  test.describe(`${w}×${hgt}`, () => {
    test.beforeEach(async ({ page }) => page.setViewportSize({ width: w, height: hgt }));

    for (const data of ['sample', 'empty']) {
      for (const [name, route, step] of PAGES) {
        test(`${name}, ${data}: nothing to tap in the top quarter`, async ({ page }) => {
          await boot(page, { data, route });
          if (step) await step(page);
          await settle(page, 350);
          await page.evaluate(() => window.scrollTo(0, 0));
          expect(await topQuarter(page, hgt)).toEqual([]);
          expect(await smallTargets(page)).toEqual([]);
        });
      }
    }

    test('damaged save: nothing to tap in the top quarter', async ({ page }) => {
      await boot(page, { raw: '{not json' });
      await expect(page.getByRole('button', { name: 'Start fresh' })).toBeVisible();
      expect(await topQuarter(page, hgt)).toEqual([]);
    });

    for (const [name, route, step] of SHEETS) {
      test(`sheet "${name}": at most 70% tall, nothing to tap in the top quarter`, async ({ page }) => {
        await boot(page, { route });
        await step(page);
        await page.locator('dialog[open] .sheet').last().waitFor();
        await settle(page, 350);
        const box = await page.locator('dialog[open] .sheet').last().boundingBox();
        expect(box.height).toBeLessThanOrEqual(hgt * 0.7 + 0.5);
        expect(await topQuarter(page, hgt, 'dialog[open]:last-of-type .sheet')).toEqual([]);
        expect(await smallTargets(page, 'dialog[open]:last-of-type .sheet')).toEqual([]);
        // Its buttons sit in the footer, at the bottom of the screen.
        const foot = await page.locator('dialog[open] .sheet-foot').last().boundingBox();
        expect(foot.y + foot.height).toBeGreaterThan(hgt - 120);
      });
    }

    test('the bird check’s bubble and its buttons sit in the lower half', async ({ page }) => {
      await boot(page);
      await SHEETS.find(([n]) => n === 'bird check')[2](page);
      const b = await page.locator('dialog.bird-check .bubble').boundingBox();
      expect(b.y).toBeGreaterThan(hgt / 2);
      expect(b.y + b.height).toBeLessThan(hgt);
      expect(await smallTargets(page, 'dialog.bird-check .bubble')).toEqual([]);
    });
  });
}

test('chips and segments are tappable across 44px, not just the 36px you see', async ({ page }) => {
  await boot(page, { route: 'insights' });
  const probe = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const hits = [r.top - 3.5, r.bottom + 3.5].map((y) => el.contains(document.elementFromPoint(x, y)));
      return { height: r.height, hits };
    }, sel);
  expect(await probe('#dock .segmented button:nth-child(2)')).toEqual({ height: 36, hits: [true, true] });
  await page.getByRole('link', { name: 'Home' }).click();
  await page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
  await settle(page, 700);
  expect(await probe('dialog[open] .preset-slot .chip')).toEqual({ height: 36, hits: [true, true] });
});

test('the dock never covers the end of a page', async ({ page }) => {
  await boot(page, { route: 'activity' });
  for (const route of ['activity', 'insights']) {
    await page.getByRole('link', { name: route === 'activity' ? 'Activity' : 'Insights' }).click();
    await settle(page, 400);
    const m = await page.evaluate((r) => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const last = document.querySelector(`section[data-page=${r}]`).lastElementChild.getBoundingClientRect();
      const dock = document.getElementById('dock-stack').getBoundingClientRect();
      return { lastBottom: last.bottom, dockTop: dock.top, dockHeight: dock.height };
    }, route);
    expect(m.dockHeight).toBeGreaterThan(40);
    expect(m.lastBottom).toBeLessThanOrEqual(m.dockTop);
  }
});
