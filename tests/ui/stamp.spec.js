// The service worker's precache list and version match the files in docs/ (run `npm run stamp`).
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expected, stampText } from '../../scripts/stamp-sw.mjs';

test('sw.js is stamped for the current files', async () => {
  const src = await readFile(new URL('../../docs/sw.js', import.meta.url), 'utf8');
  expect(stampText(src, await expected()) === src, 'run npm run stamp').toBe(true);
});

test('the manifest is valid and uses relative paths', async ({ request }) => {
  const res = await request.get('/budget-bird/manifest.webmanifest');
  expect(res.headers()['content-type']).toContain('application/manifest+json');
  const m = await res.json();
  expect(m).toMatchObject({ name: 'Budget Bird', short_name: 'Budget Bird', start_url: './', scope: './', display: 'standalone' });
  for (const icon of m.icons) expect((await request.get(`/budget-bird/${icon.src}`)).ok()).toBe(true);
  expect(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
});
