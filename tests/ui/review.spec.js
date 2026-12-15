// The monthly review on screen (MONTHLY-REVIEW.md §1–6): when it opens, what it shows, the
// overspent marks, the way in from Insights, the fit at 390×844 in every theme, its colours,
// hidden amounts, and its motion (a tap skips to the end; Reduce Motion fades it in at once).
import { test, expect } from '@playwright/test';
import { boot, settle, saved } from './boot.js';
import { reviewState } from '../fixtures/review.js';
import { emptyState } from '../fixtures/sample.js';
import { monthReview, lastMonth, MESSAGES } from '../../docs/js/logic/review.js';

const THEMES = ['budget-bird', 'apple-dark', 'harbour-night'];
const review = (page) => page.locator('.review');
const done = (page) => review(page).getByRole('button', { name: 'Done', exact: true });
const rows = (page) => review(page).locator('.review-row');
/** A tap on the page (not a button) shows the finished page at once. */
async function skip(page) {
  await review(page).waitFor();
  await review(page).locator('.review-chart').click();
  await settle(page, 400);
}
/** What the page shows once finished. */
const shown = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('.review');
    const visible = (el) => getComputedStyle(el).opacity === '1';
    return {
      title: r.querySelector('.review-title').textContent,
      range: r.querySelector('.review-range').textContent,
      total: r.querySelector('.review-total').textContent,
      centre: r.querySelector('.review-centre')?.textContent,
      rows: [...r.querySelectorAll('.review-row')].map((li) => [li.querySelector('.row-name').textContent, li.querySelector('.review-amount').firstChild.textContent, li.querySelector('.review-plus')?.textContent ?? '']),
      overspent: [...r.querySelectorAll('.review-amount.overspent')].map((a) => a.closest('li').querySelector('.row-name').textContent),
      said: r.querySelector('.review-bubble').textContent,
      offsets: [...r.querySelectorAll('.review-slice')].map((c) => Number(c.getAttribute('stroke-dashoffset'))),
      allVisible: [...r.querySelectorAll('.review-row, .review-out, .review-plus, .review-bubble, .review-centre')].every(visible),
      buttons: [...r.querySelectorAll('button')].map((b) => b.textContent),
    };
  });

/* ---------- When it opens (§1) ---------- */

test('opens by itself once after a month ends, and not again once closed', async ({ page }) => {
  await boot(page, { state: reviewState(), review: true });
  await expect(review(page)).toBeVisible();
  // Nothing behind it can be reached while it shows.
  expect(await page.locator('#main').getAttribute('inert')).toBe('');
  expect((await saved(page)).ui.alertsShown).toContain('review|2026-11-01');
  await skip(page);
  await done(page).click();
  await expect(review(page)).toHaveCount(0);
  expect(await page.locator('#main').getAttribute('inert')).toBeNull();
  await page.reload();
  await settle(page, 800);
  await expect(review(page)).toHaveCount(0);
});

test('doesn’t open by itself for a month with fewer than 5 spending entries', async ({ page }) => {
  const s = emptyState();
  let n = 0;
  const e = (amount, categoryId, type = 'out') => ({ id: `x${++n}`, type, name: 'x', amount, categoryId, date: '2026-11-10', note: '', createdAt: n });
  // Four spends; a balance fix and income don't count.
  s.entries = [e(1000, 'food'), e(1000, 'food'), e(1000, 'fun'), e(1000, 'transport'), e(500, 'adjust'), e(90000, 'allowance', 'in')];
  await boot(page, { state: s, review: true });
  await settle(page, 800);
  await expect(review(page)).toHaveCount(0);
});

/* ---------- What it shows (§2, §5) ---------- */

test('the total and every row match the logic to the cent; split shares count, the rest of the money that only moves doesn’t', async ({ page }) => {
  const s = reviewState();
  s.owed = [
    { id: 'o1', dir: 'in', person: 'Amy', amount: 3000, date: '2026-11-03', createdAt: 1, entryId: 'split' },
    { id: 'o2', dir: 'out', person: 'Ben', amount: 5000, categoryId: 'fun', date: '2026-11-01', createdAt: 1 },
  ];
  s.goals = [{ id: 'g1', name: 'Trip', target: 100000, deadline: null }];
  s.goalMoves = [{ id: 'm1', goalId: 'g1', amount: 40000, date: '2026-11-05', createdAt: 1 }];
  s.entries.push(
    { id: 'split', type: 'out', name: 'Dinner', amount: 6000, share: 3000, categoryId: 'food', date: '2026-11-03', note: '', createdAt: 2 },
    { id: 'fix', type: 'out', name: 'Balance fix', amount: 777, categoryId: 'adjust', date: '2026-11-20', note: '', createdAt: 3 },
    { id: 'repay', type: 'out', name: 'Paid Ben back', amount: 5000, categoryId: 'fun', owedId: 'o2', date: '2026-11-21', note: '', createdAt: 4 },
    { id: 'back', type: 'in', name: 'Amy paid back', amount: 3000, categoryId: 'owed', owedId: 'o1', date: '2026-11-22', note: '', createdAt: 5 },
  );
  const logic = monthReview(s, lastMonth(s, '2026-12-11'));
  expect(logic.total).toBe(310250); // 3,072.50 + your 30.00 of the dinner
  await boot(page, { state: s, review: true });
  await skip(page);
  const v = await shown(page);
  expect(v.title).toBe('November');
  expect(v.range).toBe('Spent 1 to 30 Nov');
  expect(v.total).toBe('HK$3,102.50');
  expect(v.rows).toEqual([
    ['Food', 'HK$1,314.50', ''],
    ['Transport', 'HK$512', '+HK$62'],
    ['Fun', 'HK$468', '+HK$68'],
    ['Shopping', 'HK$455', ''],
    ['School', 'HK$210', ''],
    ['Other', 'HK$143', ''],
  ]);
  expect(v.rows.map((r) => r[0])).toEqual(logic.slices.map((x) => x.name));
  expect(v.centre).toBe(`Food${Math.round((131450 / 310250) * 100)}%`);
});

test('the donut: the top 5 and Other, drawn as slices that close the ring', async ({ page }) => {
  await boot(page, { state: reviewState(), review: true });
  await skip(page);
  const ring = await page.evaluate(() =>
    [...document.querySelectorAll('.review-slice')].map((c) => ({
      start: Number(/rotate\(([-\d.]+)/.exec(c.getAttribute('transform'))[1]) + 90,
      len: Number(c.getAttribute('stroke-dasharray').split(' ')[0]),
      r: Number(c.getAttribute('r')),
      colour: c.style.stroke,
    })),
  );
  expect(ring).toHaveLength(6);
  const C = 2 * Math.PI * ring[0].r;
  // Each slice is its share of the circle less the 1.5px gap; together with the gaps they make the whole.
  const sweeps = ring.map((s) => ((s.len + 1.5) / C) * 360);
  expect(sweeps.reduce((a, b) => a + b, 0)).toBeCloseTo(360, 6);
  // Each starts where the one before ends (its turn is written to 4 places).
  for (let i = 1; i < ring.length; i++) expect(ring[i].start).toBeCloseTo(ring[i - 1].start + sweeps[i - 1], 3);
  expect(ring.map((s) => s.colour)).toEqual(['var(--slice-1)', 'var(--slice-2)', 'var(--slice-3)', 'var(--slice-4)', 'var(--slice-5)', 'var(--slice-6)']);
});

test('overspent: exactly the categories over a limit are marked and named, and Adjust limits opens Budgets', async ({ page }) => {
  await boot(page, { state: reviewState(), review: true });
  await skip(page);
  const v = await shown(page);
  // Shopping has a limit it stayed under; School has no limit at all.
  expect(v.overspent).toEqual(['Transport', 'Fun']);
  expect(v.said).toBe(MESSAGES.over[0]('Transport and Fun', false));
  expect(v.buttons).toEqual(['Adjust limits', 'Done']);
  // Both amounts, and what they went over by, in money-out.
  const colours = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--money-out)';
    const out = getComputedStyle(probe).color;
    probe.remove();
    return { out, marked: [...document.querySelectorAll('.review-out, .review-plus')].map((el) => getComputedStyle(el).color) };
  });
  expect(colours.marked).toEqual(Array(4).fill(colours.out));
  await review(page).getByRole('button', { name: 'Adjust limits' }).click();
  await expect(review(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#budgets$/);
});

test('a month with every limit held: nothing marked, one button, a held line', async ({ page }) => {
  await boot(page, { state: reviewState({ over: false }), review: true });
  await skip(page);
  const v = await shown(page);
  expect(v.overspent).toEqual([]);
  expect(v.buttons).toEqual(['Done']);
  expect(MESSAGES.held).toContain(v.said);
});

test('Insights → Month: Monthly reviews lists every ended month, and a month opens its review', async ({ page }) => {
  await boot(page, { state: reviewState(), route: 'insights' });
  await settle(page, 600);
  await expect(review(page)).toHaveCount(0); // seen already
  await page.locator('section[data-page=insights]').getByRole('button', { name: 'Monthly reviews' }).click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.locator('.sheet-title')).toHaveText('Monthly reviews');
  await expect(sheet.locator('.rows .row')).toHaveText(['NovemberHK$3,072.50']);
  await sheet.getByRole('button', { name: /November/ }).click();
  await expect(review(page)).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await skip(page);
  expect((await shown(page)).total).toBe('HK$3,072.50');
  await done(page).click();
  await expect(review(page)).toHaveCount(0);
});

test('no Monthly reviews row before any month with spending has ended', async ({ page }) => {
  const s = emptyState();
  s.entries = [{ id: 'a', type: 'out', name: 'Lunch', amount: 4800, categoryId: 'food', date: '2026-12-02', note: '', createdAt: 1 }];
  await boot(page, { state: s, route: 'insights' });
  await settle(page, 400);
  await expect(page.locator('section[data-page=insights]').getByRole('button', { name: 'Monthly reviews' })).toHaveCount(0);
});

/* ---------- Fit and colour (§3, §6) ---------- */

for (const theme of THEMES) {
  test(`fits 390×844 with six slices and a three-line bubble, nothing tappable up top: ${theme}`, async ({ page }) => {
    // October's line is the longest; an iPhone's safe areas are 47px above and 34px below.
    await boot(page, { state: reviewState({ theme, month: '2026-10' }), route: 'insights' });
    await page.addStyleTag({ content: ':root { --safe-top: 47px; --safe-bottom: 34px; }' });
    await page.locator('section[data-page=insights]').getByRole('button', { name: 'Monthly reviews' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: /October/ }).click();
    await skip(page);
    const m = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const text = document.querySelector('.review-bubble .bubble-text');
      const pg = document.querySelector('.review-page');
      return {
        slices: document.querySelectorAll('.review-slice').length,
        lines: Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)),
        overflow: pg.scrollHeight - pg.clientHeight,
        list: box('.review-list').bottom,
        talk: box('.review-talk').top,
        bubble: box('.review-bubble'),
        foot: box('.review-foot'),
        buttons: [...document.querySelectorAll('.review button')].map((b) => b.getBoundingClientRect().top),
        chart: box('.review-chart'),
        wide: document.documentElement.scrollWidth,
      };
    });
    expect(m.slices).toBe(6);
    expect(m.lines).toBe(3);
    expect(m.overflow).toBe(0);
    expect(m.talk).toBeGreaterThanOrEqual(m.list);
    expect(m.bubble.bottom).toBeLessThanOrEqual(m.foot.top);
    expect(m.foot.bottom).toBeLessThanOrEqual(844 - 34 - 16);
    expect(m.chart.width).toBe(200);
    for (const top of m.buttons) expect(top).toBeGreaterThan(844 * 0.25);
    expect(m.wide).toBe(390);
  });
}

// Machado et al. (2009) at full severity, and CIEDE2000, for neighbouring slices.
const CVD = {
  none: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (hex) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const sim = (c, m) => m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])));
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a, b) => {
  const [x, y] = [luminance(rgb(a)), luminance(rgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
function lab([r, g, b]) {
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
function de2000([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (x, y) => (x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360);
  const h1 = hp(ap1, b1), h2 = hp(ap2, b2);
  let dh = h2 - h1;
  if (Cp1 * Cp2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = Cp2 - Cp1, dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lb = (L1 + L2) / 2, Cpb = (Cp1 + Cp2) / 2;
  let hb = h1 + h2;
  if (Cp1 * Cp2 !== 0) hb = Math.abs(h1 - h2) > 180 ? (h1 + h2 + 360) / 2 : (h1 + h2) / 2;
  const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2), SC = 1 + 0.045 * Cpb, SH = 1 + 0.015 * Cpb * T;
  const RT = -2 * Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

test('slice colours: the ink outline at 3:1 on the page, neighbours apart under colour blindness, no money colour', async ({ page }) => {
  await boot(page, { state: reviewState() });
  for (const theme of THEMES) {
    const c = await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      const css = getComputedStyle(document.documentElement);
      const v = (n) => css.getPropertyValue(n).trim().toLowerCase();
      return { page: v('--page'), ink: v('--ink'), in: v('--money-in'), out: v('--money-out'), slices: [1, 2, 3, 4, 5, 6].map((i) => v(`--slice-${i}`)) };
    }, theme);
    expect(c.slices.every((s) => /^#[0-9a-f]{6}$/.test(s)), theme).toBe(true);
    expect(contrast(c.ink, c.page), `${theme} outline`).toBeGreaterThanOrEqual(3);
    expect(c.slices, theme).not.toContain(c.in);
    expect(c.slices, theme).not.toContain(c.out);
    for (const [kind, m] of Object.entries(CVD)) {
      c.slices.forEach((s, i) => {
        const next = c.slices[(i + 1) % 6];
        expect(de2000(lab(sim(rgb(s), m)), lab(sim(rgb(next), m))), `${theme} ${kind} slice ${i + 1}–${((i + 1) % 6) + 1}`).toBeGreaterThanOrEqual(10);
      });
    }
  }
});

test('hidden amounts stay hidden; the donut and its share still show', async ({ page }) => {
  await boot(page, { state: reviewState({ hidden: true }), review: true });
  await skip(page);
  const v = await shown(page);
  expect(v.total).toBe('HK$••••');
  for (const [, amount, plus] of v.rows) {
    expect(amount).toBe('HK$••••');
    if (plus) expect(plus).toBe('+HK$••••');
  }
  expect(v.centre).toBe('Food42%');
  expect(v.offsets.every((o) => o === 0)).toBe(true);
});

/* ---------- Motion (§4) ---------- */

test('a tap during the animation shows the finished page at once', async ({ page }) => {
  await boot(page, { state: reviewState(), review: true });
  await review(page).waitFor();
  await page.waitForTimeout(400);
  const before = await shown(page);
  expect(before.offsets.some((o) => o > 0)).toBe(true); // not drawn yet
  expect(before.allVisible).toBe(false);
  await review(page).locator('.review-chart').click();
  await settle(page, 300);
  const after = await shown(page);
  expect(after.total).toBe('HK$3,072.50');
  expect(after.offsets.every((o) => o === 0)).toBe(true);
  expect(after.allVisible).toBe(true);
  await expect(page.locator('.flight-bird')).toBeVisible();
  // It stays finished: nothing left to play.
  await page.waitForTimeout(3000);
  expect(await shown(page)).toEqual(after);
});

test('Reduce Motion: it all fades in together in 300ms, with nothing drawn, counted or flown', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Record the review's fades as they start: the loading screen goes first now (150ms under
  // Reduce Motion), so by the time the page is handed over the 300ms fade may have finished.
  await page.addInitScript(() => {
    window.__reviewFades = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      if (this.classList?.contains('review')) window.__reviewFades.push(typeof opts === 'number' ? opts : opts?.duration);
      return animate.call(this, frames, opts);
    };
  });
  await boot(page, { state: reviewState(), review: true });
  await review(page).waitFor();
  const at = await page.evaluate(() => ({
    fades: window.__reviewFades,
    pose: document.querySelector('.flight-bird')?.dataset.pose,
    offsets: [...document.querySelectorAll('.review-slice')].map((c) => Number(c.getAttribute('stroke-dashoffset'))),
    total: document.querySelector('.review-total').textContent,
  }));
  expect(at.fades).toEqual([300]);
  expect(at.pose).toBe('sit'); // sitting from the start: it never flew in
  expect(at.offsets.every((o) => o === 0)).toBe(true);
  expect(at.total).toBe('HK$3,072.50');
  await settle(page, 400);
  expect((await shown(page)).allVisible).toBe(true);
});

test('a swipe down closes it', async ({ page }) => {
  await boot(page, { state: reviewState(), review: true });
  await skip(page);
  await page.mouse.move(195, 420);
  await page.mouse.down();
  for (let y = 440; y <= 760; y += 40) await page.mouse.move(195, y);
  await page.mouse.up();
  await expect(review(page)).toHaveCount(0);
  expect(await page.locator('#main').getAttribute('inert')).toBeNull();
});
