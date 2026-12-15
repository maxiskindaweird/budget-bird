// The type scale and the spacing scale.
// - Exactly five font sizes, as tokens: every font-size in the CSS is one of them, and every
//   piece of text on every page and the main sheets renders at one of the five sizes.
// - Spacing: every margin, padding and gap in the CSS is 0, 4, 8, 12, 16, 20 or 32px.
// - Corners: every border-radius is a --r-* token (cards 16, controls 12, sheets 22, marks 6,
//   capsules round), 50% for circles, 0 or inherit.
// - Header 44px tall with a 28px bird; rows 44px; inputs never below 16px (Safari zooms).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boot } from './boot.js';

const CSS = ['app.css', 'tokens.css'].map((f) => [f, readFileSync(new URL(`../../docs/css/${f}`, import.meta.url), 'utf8')]);
const TOKENS = { '--fs-hero': '52px', '--fs-title': '20px', '--fs-body': '16px', '--fs-label': '13px', '--fs-tab': '11px' };
const SIZES = [52, 20, 16, 13, 11];
const SPACING = [0, 4, 8, 12, 16, 20, 32];

/** Declarations as [file, property, value], comments removed. */
function declarations() {
  const out = [];
  for (const [file, text] of CSS) {
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of clean.matchAll(/([-\w]+)\s*:\s*([^;{}]+);/g)) out.push([file, m[1], m[2].trim()]);
  }
  return out;
}

test('the CSS uses only the five font-size tokens', () => {
  const decls = declarations();
  for (const [name, value] of Object.entries(TOKENS)) {
    expect(decls.filter(([, p, v]) => p === name).map(([, , v]) => v), name).toEqual([value]);
  }
  const bad = decls
    .filter(([, p]) => p === 'font-size' || p === 'font')
    .filter(([, p, v]) => (p === 'font' ? v !== 'inherit' : !/^var\(--fs-(hero|title|body|label|tab)\)$/.test(v)))
    .map(([f, p, v]) => `${f}: ${p}: ${v}`);
  expect(bad).toEqual([]);
});

test('every margin, padding and gap is on the spacing scale', () => {
  const bad = [];
  for (const [f, p, v] of declarations()) {
    if (!/^(margin|padding|scroll-padding)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(row-|column-)?gap$/.test(p)) continue;
    for (const m of v.matchAll(/(-?\d*\.?\d+)px/g)) if (!SPACING.includes(Math.abs(Number(m[1])))) bad.push(`${f}: ${p}: ${v}`);
  }
  expect(bad).toEqual([]);
});

test('every corner uses the radius tokens', () => {
  const decls = declarations();
  const RADII = { '--r-card': '16px', '--r-control': '12px', '--r-sheet': '22px', '--r-mark': '6px', '--r-pill': '999px' };
  for (const [name, value] of Object.entries(RADII)) expect(decls.filter(([, p]) => p === name).map(([, , v]) => v), name).toEqual([value]);
  const bad = decls
    .filter(([, p]) => /^border(-(top|bottom)-(left|right))?-radius$/.test(p))
    .filter(([, , v]) => !v.split(/\s+/).every((part) => /^(0|50%|inherit|var\(--r-(card|control|sheet|mark|pill)\))$/.test(part)))
    .map(([f, p, v]) => `${f}: ${p}: ${v}`);
  expect(bad).toEqual([]);
});

/** Font sizes of every element that shows text of its own (or is a form field). */
function renderedSizes(page) {
  return page.evaluate(() => {
    const out = {};
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg, script, style, template, noscript, .sprite')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const field = el.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea');
      if (!own && !field) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const size = parseFloat(cs.fontSize);
      (out[size] ||= []).push(el.className || el.tagName);
    }
    return out;
  });
}

const PAGES = [
  ['home', null],
  ['activity', null],
  ['budgets', null],
  ['goals', null],
  ['settings', null],
  ['insights', null],
  ['insights', (p) => p.getByRole('button', { name: 'Trends', exact: true }).click()],
  ['insights', (p) => p.getByRole('button', { name: 'Due', exact: true }).click()],
  ['insights', (p) => p.getByRole('button', { name: 'Habits', exact: true }).click()],
  ['home', (p) => p.getByRole('button', { name: 'Spend', exact: true }).click()],
  ['goals', (p) => p.locator('.row', { hasText: 'Emergency fund' }).click()],
];

for (const [i, [route, step]] of PAGES.entries()) {
  test(`text renders only at the five sizes: ${route}${step ? ` (${i})` : ''}`, async ({ page }) => {
    await boot(page, { route });
    if (step) await step(page);
    await page.waitForTimeout(400);
    const sizes = await renderedSizes(page);
    const off = Object.fromEntries(Object.entries(sizes).filter(([s]) => !SIZES.includes(Number(s))));
    expect(off).toEqual({});
    const fields = await page.$$eval('input:not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea', (els) =>
      els.filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize)),
    );
    for (const s of fields) expect(s).toBeGreaterThanOrEqual(16);
  });
}

test('header is 44px with a 28px bird and a 20px title; rows are 44px', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const m = await page.evaluate(() => ({
    header: document.querySelector('.header-inner').getBoundingClientRect().height,
    bird: document.querySelector('.logo').getBoundingClientRect().height,
    title: getComputedStyle(document.querySelector('#page-title')).fontSize,
    rows: [...document.querySelectorAll('section[data-page=settings] .row:not(.bar-row)')].map((r) => r.getBoundingClientRect().height),
  }));
  expect(m.header).toBe(44);
  expect(m.bird).toBe(28);
  expect(m.title).toBe('20px');
  expect(m.rows.length).toBeGreaterThan(0);
  for (const h of m.rows) expect(h).toBe(44);
});
