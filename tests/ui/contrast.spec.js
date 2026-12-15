// Contrast for every role in all three themes, read from the live CSS.
// - Text roles: 4.5:1 on page and card.
// - Bars and controls: 3:1 (bar fills against their track, ink lines against everything they
//   sit on). line and bar-track are dividers and tracks (exempt). Goal fills are pale gold;
//   their level is also given in words beside every goal bar.
// - action is only ever a fill: its label and border are checked, and it never shares a
//   colour with money-in (spending must not look like income).
// - Washes exist only in the Budget Bird theme. Text over a wash or the paper grain is
//   measured against the darkest pixel the texture can produce (its highest alpha, read from
//   the file), and only --text may sit on a wash.
import { test, expect } from '@playwright/test';
import { boot } from './boot.js';

const THEMES = ['budget-bird', 'apple-dark', 'harbour-night'];
const ROLES = ['page', 'card', 'text', 'text-dim', 'ink', 'line', 'money-in', 'money-out', 'action', 'action-ink', 'action-line', 'reserved', 'bar-track', 'bar-fill', 'goal-fill', 'wash-blue', 'wash-gold'];
const WASHES = [
  ['blot-small', 'wash-gold', ['page']],
  ['blot-round-1', 'wash-blue', ['page', 'card']],
];
const GRAIN_OPACITY = 0.04;

const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const over = (fg, bg, a) => hex(rgb(fg).map((f, i) => f * a + rgb(bg)[i] * (1 - a)));
function lum(h) {
  const [r, g, b] = rgb(h).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('all three themes pass contrast, including text over washes and grain', async ({ page }) => {
  await boot(page);
  // Highest alpha in each texture file.
  const alpha = await page.evaluate(async (names) => {
    const out = {};
    for (const n of names) {
      const img = new Image();
      img.src = `./textures/${n}.webp`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let max = 0;
      for (let i = 3; i < d.length; i += 4) max = Math.max(max, d[i]);
      out[n] = max / 255;
    }
    return out;
  }, [...WASHES.map((w) => w[0]), 'grain']);

  const failures = [];
  for (const theme of THEMES) {
    const v = await page.evaluate(
      ([t, names]) => {
        document.documentElement.dataset.theme = t;
        const cs = getComputedStyle(document.documentElement);
        return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()]));
      },
      [theme, ROLES],
    );
    const check = (fg, bg, min, why) => {
      const r = ratio(v[fg] ?? fg, v[bg] ?? bg);
      if (r < min) failures.push(`${theme}: ${fg} on ${bg} ${r.toFixed(2)} < ${min} (${why})`);
    };
    const textRoles = ['text', 'text-dim', 'money-in', 'money-out', 'reserved'];
    for (const fg of textRoles) for (const bg of ['page', 'card']) check(fg, bg, 4.5, 'text');
    check('action-ink', 'action', 4.5, 'button label');
    check('page', 'text', 4.5, 'selected chip label');
    for (const bg of ['page', 'card']) check('action-line', bg, 3, 'button edge');
    for (const fg of ['bar-fill', 'money-out', 'money-in']) for (const bg of ['page', 'card', 'bar-track']) check(fg, bg, 3, 'bar fill');
    for (const bg of ['page', 'card', 'bar-track']) check('ink', bg, 3, 'pen line and bar outline');
    if (v.action.toLowerCase() === v['money-in'].toLowerCase()) failures.push(`${theme}: action is the money-in colour`);

    if (theme === 'budget-bird') {
      // Text over a wash, at the wash's darkest pixel.
      for (const [file, wash, bgs] of WASHES) {
        for (const bg of bgs) check('text', over(v[wash], v[bg], alpha[file]), 4.5, `text over ${wash} (${file}) on ${bg}`);
      }
    }
    // Every text role over the paper grain at its darkest.
    const grained = over(v.ink, v.page, alpha.grain * GRAIN_OPACITY);
    for (const fg of textRoles) check(fg, grained, 4.5, 'text over paper grain');
  }
  expect(failures).toEqual([]);
});

/** Which watercolour layers are drawn, read from computed styles. */
function washes(page) {
  return page.evaluate(() => {
    const drawn = (sel, pseudo) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el, pseudo);
      return cs.display !== 'none' && (!pseudo || (cs.content !== 'none' && cs.content !== 'normal'));
    };
    const probe = document.createElement('span');
    probe.style.color = 'var(--text)';
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    const tab = getComputedStyle(document.querySelector('.tab[aria-current=page]'));
    return {
      hero: drawn('.hero', '::before'),
      tab: drawn('.tab[aria-current=page]', '::before'),
      bar: drawn('.bar-fill', '::before'),
      emptyWash: drawn('.empty-wash'),
      tabIsText: tab.color === text,
      tabWeight: tab.fontWeight,
      captionIsText: document.querySelector('.empty-bird figcaption') ? getComputedStyle(document.querySelector('.empty-bird figcaption')).color === text : null,
    };
  });
}

test('Budget Bird: washes only in bar fills and the tab marker, none behind the balance', async ({ page }) => {
  await boot(page);
  expect(await washes(page)).toMatchObject({ hero: false, tab: true, bar: true, tabIsText: true });
  const grain = await page.evaluate(() => {
    const g = getComputedStyle(document.body, '::before');
    return { opacity: Number(g.opacity), events: g.pointerEvents };
  });
  expect(grain.opacity).toBeLessThanOrEqual(0.04);
  expect(grain.events).toBe('none');
});

test('Budget Bird: the empty-state bird sits on a wash, with --text under it', async ({ page }) => {
  await boot(page, { data: 'empty', route: 'goals' });
  expect(await washes(page)).toMatchObject({ emptyWash: true, captionIsText: true });
});

for (const theme of ['apple-dark', 'harbour-night']) {
  test(`${theme}: no washes; the selected tab is --text at weight 500`, async ({ page }) => {
    await boot(page, { theme });
    expect(await washes(page)).toMatchObject({ hero: false, tab: false, bar: false, tabIsText: true, tabWeight: '500' });
  });
  test(`${theme}: no wash behind the empty-state bird`, async ({ page }) => {
    await boot(page, { data: 'empty', theme, route: 'goals' });
    expect(await washes(page)).toMatchObject({ emptyWash: false });
  });
}
