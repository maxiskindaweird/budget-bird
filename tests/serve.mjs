// Local static server for tests and screenshots. Serves docs/ at /budget-bird/ (the same path
// GitHub Pages uses) and the blank test harness at /__test__/. Localhost only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.PORT || 4319);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const MOUNTS = [
  ['/budget-bird/', join(root, 'docs')],
  ['/__test__/', join(root, 'tests', 'harness')],
];

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/budget-bird') {
    res.writeHead(302, { Location: '/budget-bird/' });
    return res.end();
  }
  const mount = MOUNTS.find(([prefix]) => url.pathname.startsWith(prefix));
  if (!mount) {
    res.writeHead(404);
    return res.end('Not found');
  }
  let rel = decodeURIComponent(url.pathname.slice(mount[0].length));
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(mount[1], rel));
  if (!file.startsWith(mount[1])) {
    res.writeHead(403);
    return res.end();
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    // As GitHub Pages does: a missing path in the app gets the app's 404 page, with status 404.
    const page = mount[0] === '/budget-bird/' ? await readFile(join(mount[1], '404.html')).catch(() => null) : null;
    res.writeHead(404, page ? { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' } : {});
    res.end(page ?? 'Not found');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Budget Bird test server: http://localhost:${PORT}/budget-bird/`));
