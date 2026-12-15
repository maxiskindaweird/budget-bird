// Before deploying (PRE-DEPLOY.md): kept out of search engines, small images, a 404 page, a
// privacy page, and updates that reach the phone.
import { test, expect } from '@playwright/test';
import { readdir, readFile, writeFile, cp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot, stateFor, KEY, TODAY } from './boot.js';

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

/* ---------- §6 Updates reach the phone ---------- */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };

/** Two builds of the app, A (docs/ as it is) and B (one marker and a new cache name, as a
 *  deploy stamps it), served one at a time at /budget-bird/ by a server of the test's own. */
async function twoVersions(info) {
  const dirs = { A: info.outputPath('A'), B: info.outputPath('B') };
  for (const d of Object.values(dirs)) await cp(DOCS, d, { recursive: true });
  const index = join(dirs.B, 'index.html');
  await writeFile(index, (await readFile(index, 'utf8')).replace('<head>', '<head>\n  <meta name="build" content="B">'));
  const sw = join(dirs.B, 'sw.js');
  await writeFile(sw, (await readFile(sw, 'utf8')).replace(/const VERSION = '[^']*';/, "const VERSION = 'budgetbird-version-b';"));
  let live = dirs.A;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/budget-bird\//, '');
    const file = join(live, path === '' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/budget-bird/`,
    deploy: (name) => (live = dirs[name]),
    close: () => new Promise((ok) => server.close(ok)),
  };
}

async function openVersionA(page, site) {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  await page.addInitScript(([key, text]) => localStorage.getItem(key) || localStorage.setItem(key, text), [KEY, JSON.stringify(stateFor())]);
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}
const build = (page) => page.evaluate(() => document.querySelector('meta[name="build"]')?.content ?? 'A').catch(() => 'reloading');
const checkForUpdate = (page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
const updateToast = (page) => page.locator('.toast', { hasText: 'New version ready' });

test('a new deploy: the page on A offers Reload, which lands on B with the save unchanged', async ({ page }, info) => {
  const site = await twoVersions(info);
  try {
    await openVersionA(page, site);
    // The first visit is not an update.
    await page.waitForTimeout(1500);
    await expect(updateToast(page)).toHaveCount(0);
    await page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
    await page.locator('dialog[open]').getByRole('button', { name: /^Log MTR/ }).click();
    await page.waitForTimeout(700);
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    site.deploy('B');
    await checkForUpdate(page);
    // A keeps running A, and says so; the toast stays until used.
    await expect(updateToast(page)).toBeVisible();
    expect(await build(page)).toBe('A');
    await page.waitForTimeout(7000);
    await expect(updateToast(page)).toBeVisible();
    await updateToast(page).getByRole('button', { name: 'Reload' }).click();
    await expect.poll(() => build(page)).toBe('B');
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(before);
    await expect(page.locator('.hero-figure')).toBeVisible();
    // Only the new cache is left.
    expect(await page.evaluate(() => caches.keys())).toEqual(['budgetbird-version-b']);
    await expect(updateToast(page)).toHaveCount(0);
  } finally {
    await site.close();
  }
});

test('never with a sheet open: the toast waits for the sheet to close', async ({ page }, info) => {
  const site = await twoVersions(info);
  try {
    await openVersionA(page, site);
    await page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
    await page.locator('dialog[open] .sheet').waitFor();
    site.deploy('B');
    await checkForUpdate(page);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting)))).toBe(true);
    await page.waitForTimeout(1500);
    await expect(updateToast(page)).toHaveCount(0);
    expect(await build(page)).toBe('A');
    await page.keyboard.press('Escape');
    await expect(updateToast(page)).toBeVisible();
    // A sheet opening steps it aside again.
    await page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
    await expect(updateToast(page)).toHaveCount(0);
    expect(await build(page)).toBe('A');
  } finally {
    await site.close();
  }
});

test('any change to the app gives the service worker a new cache name', async ({}, info) => {
  const { expected } = await import('../../scripts/stamp-sw.mjs');
  const copy = info.outputPath('docs');
  await cp(DOCS, copy, { recursive: true });
  const now = await expected();
  expect((await expected(copy)).version).toBe(now.version);
  await writeFile(join(copy, 'css/app.css'), (await readFile(join(copy, 'css/app.css'), 'utf8')) + '\n');
  const next = await expected(copy);
  expect(next.version).toMatch(/^budgetbird-[0-9a-f]{10}$/);
  expect(next.version).not.toBe(now.version);
  // sw.js carries it: the browser sees a changed worker, which is what starts an update.
  const sw = await readFile(DOCS + 'sw.js', 'utf8');
  expect(sw).toContain(`const VERSION = '${now.version}';`);
  expect(sw).not.toContain('skipWaiting()),');
});
