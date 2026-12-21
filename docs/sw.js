// Offline cache for Budget Bird. Precaches the whole app under a versioned cache name.
// Other github.io project sites share this origin, so it only ever deletes caches
// named "budgetbird-…", and only its own old versions.
// VERSION and FILES are written by `npm run stamp` (scripts/stamp-sw.mjs); a test checks they're current.
const VERSION = 'budgetbird-549470c29f';
const FILES = [
  './',
  './404.html',
  './brand/apple-touch-icon.png',
  './brand/bird-160.png',
  './brand/bird-512.png',
  './brand/bird-flight.svg',
  './brand/favicon-32.png',
  './brand/icon-192.png',
  './brand/icon-512.png',
  './brand/icon-maskable-512.png',
  './css/app.css',
  './css/tokens.css',
  './fonts/Geist-wght.woff2',
  './fonts/GeistMono-wght.woff2',
  './fonts/Newsreader-latin-opsz-wght.woff2',
  './fonts/OFL-Geist.txt',
  './fonts/OFL-Newsreader.txt',
  './index.html',
  './js/app.js',
  './js/badge.js',
  './js/birdcheck.js',
  './js/chart.js',
  './js/ctx.js',
  './js/dom.js',
  './js/feed.js',
  './js/flight.js',
  './js/lock.js',
  './js/logic/actions.js',
  './js/logic/alerts.js',
  './js/logic/backup.js',
  './js/logic/bills.js',
  './js/logic/budgetMonth.js',
  './js/logic/categories.js',
  './js/logic/csv.js',
  './js/logic/currency.js',
  './js/logic/dates.js',
  './js/logic/goals.js',
  './js/logic/habits.js',
  './js/logic/insights.js',
  './js/logic/ledger.js',
  './js/logic/meter.js',
  './js/logic/money.js',
  './js/logic/overspend.js',
  './js/logic/owed.js',
  './js/logic/reminders.js',
  './js/logic/review.js',
  './js/logic/search.js',
  './js/logic/state.js',
  './js/logic/store.js',
  './js/logic/suggest.js',
  './js/logic/webauthn.js',
  './js/menu.js',
  './js/motion.js',
  './js/pages/activity.js',
  './js/pages/budgets.js',
  './js/pages/goals.js',
  './js/pages/home.js',
  './js/pages/insights.js',
  './js/pages/owed.js',
  './js/pages/settings.js',
  './js/platform.js',
  './js/press.js',
  './js/review.js',
  './js/setup.js',
  './js/sheet.js',
  './js/sheets/bill.js',
  './js/sheets/categories.js',
  './js/sheets/entry.js',
  './js/sheets/fix.js',
  './js/sheets/goal.js',
  './js/sheets/limit.js',
  './js/sheets/move.js',
  './js/sheets/open.js',
  './js/sheets/owed.js',
  './js/sheets/preset.js',
  './js/sound.js',
  './js/splash.js',
  './js/spring.js',
  './js/swipe.js',
  './js/toast.js',
  './js/ui.js',
  './js/update.js',
  './manifest.webmanifest',
  './privacy.html',
  './robots.txt',
  './textures/blot-round-1.webp',
  './textures/blot-small.webp',
  './textures/grain.webp',
  './textures/tint.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
});

// A new version waits until the page's Reload asks it to take over (the first install doesn't
// wait: there's nothing to replace).
self.addEventListener('message', (event) => {
  if (event.data === 'take-over') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('budgetbird-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      if (req.mode === 'navigate') {
        // A page we keep (the app, privacy, 404) opens from the cache, so it works offline.
        const page = await cache.match(req, { ignoreSearch: true });
        if (page) return page;
        // Any other path: GitHub Pages answers with the 404 page; offline, the kept copy of it.
        try {
          return await fetch(req);
        } catch {
          return (await cache.match('./404.html')) || Response.error();
        }
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      return fetch(req);
    })(),
  );
});
