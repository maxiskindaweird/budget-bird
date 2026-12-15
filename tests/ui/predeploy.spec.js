// Before deploying (PRE-DEPLOY.md): kept out of search engines, small images, a 404 page, a
// privacy page, and updates that reach the phone.
import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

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
