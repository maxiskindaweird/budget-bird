// Before deploying (PRE-DEPLOY.md): kept out of search engines, small images, a 404 page, a
// privacy page, and updates that reach the phone.
import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { boot } from './boot.js';

const DOCS = fileURLToPath(new URL('../../docs/', import.meta.url));
const htmlPages = async () => (await readdir(DOCS)).filter((f) => f.endsWith('.html'));

/* ---------- §2 Out of search engines ---------- */

test('every page says noindex, nofollow; robots.txt blocks everything; no sitemap', async ({ request }) => {
  const pages = await htmlPages();
  expect(pages).toContain('index.html');
  for (const f of pages) {
    const html = await readFile(DOCS + f, 'utf8');
    expect(html, f).toContain('<meta name="robots" content="noindex, nofollow">');
  }
  const robots = await request.get('/budget-bird/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');
  expect((await readdir(DOCS)).filter((f) => /sitemap/i.test(f))).toEqual([]);
});

/* ---------- §3 Small images ---------- */

test('brand images: the two big ones under 100KB, all under 400KB, every size as drawn', async () => {
  const dir = DOCS + 'brand/';
  const files = await readdir(dir);
  let all = 0;
  const sizes = {};
  for (const f of files) {
    const bytes = await readFile(dir + f);
    all += bytes.length;
    sizes[f] = bytes.length;
  }
  expect(sizes['bird-512.png']).toBeLessThan(100_000);
  expect(sizes['icon-512.png']).toBeLessThan(100_000);
  expect(all).toBeLessThan(400_000);
  // Compressed only: no PNG was cropped or resized (width × height from the IHDR chunk).
  const dims = {};
  for (const f of files.filter((f) => f.endsWith('.png'))) {
    const b = await readFile(dir + f);
    dims[f] = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  }
  expect(dims).toEqual({
    'apple-touch-icon.png': '180x180',
    'bird-160.png': '155x160',
    'bird-512.png': '497x512',
    'favicon-32.png': '32x32',
    'icon-192.png': '192x192',
    'icon-512.png': '512x512',
    'icon-maskable-512.png': '512x512',
  });
});

/* ---------- §4 A 404 page ---------- */

const lostPage = async (page) => {
  await expect(page.locator('.lost-title')).toHaveText('This page flew off.');
  await expect(page.locator('.lost-bird')).toHaveAttribute('src', 'brand/bird-512.png');
  expect(await page.locator('.lost-bird').evaluate((img) => img.complete && img.naturalWidth)).toBe(497);
  const back = page.getByRole('link', { name: 'Back to Budget Bird' });
  await expect(back).toHaveAttribute('href', './');
  return back;
};

test('a made-up path, at any depth, gets the 404 page in the saved theme; its button goes home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('budgetbird.state.v1', JSON.stringify({ settings: { theme: 'harbour-night' } })));
  const res = await page.goto('/budget-bird/no/such/page');
  expect(res.status()).toBe(404);
  const back = await lostPage(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'harbour-night');
  expect(await page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#0E1B1F');
  // Same styles as the app: its fonts, its type scale and the page colour of the theme.
  const look = await page.evaluate(() => {
    const t = getComputedStyle(document.querySelector('.lost-title'));
    return { font: t.fontFamily, size: t.fontSize, page: getComputedStyle(document.documentElement).backgroundColor };
  });
  expect(look).toEqual({ font: expect.stringContaining('Newsreader'), size: '20px', page: 'rgb(14, 27, 31)' });
  // Nothing to tap in the top quarter; the page doesn't scroll.
  const box = await back.boundingBox();
  expect(box.y).toBeGreaterThan(844 * 0.25);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  await back.click();
  await expect(page).toHaveURL(/\/budget-bird\/$/);
});

test('the 404 page falls back to Budget Bird when the save is missing or damaged', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('budgetbird.state.v1', '{not json'));
  await page.goto('/budget-bird/nowhere');
  await lostPage(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'budget-bird');
  // It only read the save: the damaged copy is still there, untouched.
  expect(await page.evaluate(() => localStorage.getItem('budgetbird.state.v1'))).toBe('{not json');
});

test('offline after one visit, a made-up path still gets the 404 page', async ({ page, context }) => {
  await page.goto('/budget-bird/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/budget-bird/flew/away');
  await lostPage(page);
  await context.setOffline(false);
});

/* ---------- §5 Privacy page ---------- */

test('the privacy page: dated, the six plain statements, GitHub’s statement linked, in the saved theme', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('budgetbird.state.v1', JSON.stringify({ settings: { theme: 'apple-dark' } })));
  await page.goto('/budget-bird/privacy.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'apple-dark');
  await expect(page.locator('h1')).toHaveText('Privacy');
  await expect(page.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  const text = await page.locator('.doc-text p').allTextContents();
  expect(text.slice(1)).toEqual([
    'Budget Bird collects no personal data. There are no accounts, no analytics, no cookies and no ads.',
    'Everything you enter stays on your device, in this browser’s storage. Nothing is sent to any server.',
    'Backups are files you choose to save yourself, for example to Files or iCloud Drive.',
    'The app is hosted on GitHub Pages. GitHub may log visitors’ IP addresses when it serves the page, under GitHub’s own privacy statement.',
    'Face ID, if you switch it on, uses a passkey kept by your iPhone. The app never sees your face data.',
    'Contact: [contact email]',
  ]);
  await expect(page.getByRole('link', { name: 'GitHub’s own privacy statement' })).toHaveAttribute('href', /^https:\/\/docs\.github\.com\/.*privacy-statement$/);
  // Nothing to tap in the top quarter of a 390×844 screen; the way back is at the bottom.
  for (const link of await page.getByRole('link').all()) expect((await link.boundingBox()).y).toBeGreaterThan(844 * 0.25);
  const back = await page.getByRole('link', { name: 'Back to Budget Bird' }).boundingBox();
  expect(back.y + back.height).toBeGreaterThan(844 - 100);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1350);
});

test('Settings ends with Privacy, which opens the page; its button goes back to Settings', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const links = page.locator('.page .text-btn');
  await expect(links.last()).toHaveText('Privacy');
  await links.last().click();
  await expect(page).toHaveURL(/\/budget-bird\/privacy\.html$/);
  await expect(page.locator('h1')).toHaveText('Privacy');
  await page.getByRole('link', { name: 'Back to Budget Bird' }).click();
  await expect(page).toHaveURL(/#settings$/);
  await expect(page.locator('#page-title')).toHaveText('Settings');
});

test('the privacy page opens offline after one visit', async ({ page, context }) => {
  await page.goto('/budget-bird/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/budget-bird/privacy.html');
  await expect(page.locator('h1')).toHaveText('Privacy');
  expect(await page.evaluate(() => document.fonts.check('16px Geist'))).toBe(true);
  await context.setOffline(false);
});
