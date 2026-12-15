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
