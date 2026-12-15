// iOS 26 colours the status bar from the page: 4px below the top, in the middle, it looks for a
// fixed or sticky box with a solid background, nearly full width and over 10px tall, and paints
// the bar in its colour. If it finds none there, it blurs the top of the page instead (Max saw
// the header blurred on his iPhone, 2026-12-15). That look ignores pointer-events, so a layer
// that never takes a tap, like the paper grain, still counts. Rules as read from WebKit by
// github.com/rexdotsh/ios-pwa-top-blur; this checks them on every screen.
import { test, expect } from '@playwright/test';
import { boot, stateFor, KEY, TODAY } from './boot.js';
import { reviewState } from '../fixtures/review.js';

/** What iOS would find at the top centre, 4px down. */
const topEdge = (page) =>
  page.evaluate(() => {
    const cx = innerWidth / 2;
    const y = 4;
    const covers = (r) => r.top <= y && r.bottom > y && r.left <= cx && r.right > cx;
    // 1. No fixed layer that ignores taps (or its ::before/::after) lies over the point.
    const ghosts = [];
    for (const el of document.querySelectorAll('*')) {
      if (!el.getClientRects().length) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
        if (cs.position !== 'fixed' || cs.pointerEvents !== 'none' || cs.display === 'none') continue;
        const r = pseudo
          ? { top: parseFloat(cs.top), bottom: innerHeight - parseFloat(cs.bottom), left: parseFloat(cs.left), right: innerWidth - parseFloat(cs.right) }
          : el.getBoundingClientRect();
        if (covers(r)) ghosts.push(`${el.tagName.toLowerCase()}.${el.className}${pseudo ?? ''}`);
      }
    }
    // 2. The first fixed or sticky box at the point is solid, wide and tall enough.
    let box = document.elementFromPoint(cx, y);
    while (box && !['fixed', 'sticky'].includes(getComputedStyle(box).position)) box = box.parentElement;
    if (!box) return { ghosts, box: null };
    const cs = getComputedStyle(box);
    const r = box.getBoundingClientRect();
    const alpha = (() => {
      const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
      const parts = m ? m[1].split(/[ ,/]+/).filter(Boolean) : [];
      return parts.length > 3 ? Number(parts[3]) : 1;
    })();
    const page = getComputedStyle(document.body).getPropertyValue('--page').trim();
    return {
      ghosts,
      box: box.className || box.tagName,
      qualifies:
        alpha >= 0.75 &&
        cs.backdropFilter === 'none' &&
        Number(cs.opacity) >= 0.1 &&
        r.width >= 0.9 * (innerWidth - 8) &&
        r.height > 10 &&
        r.top <= y,
      colour: cs.backgroundColor,
      page,
    };
  });

const PAGES = ['home', 'activity', 'budgets', 'goals', 'insights', 'settings', 'owed'];

for (const theme of ['budget-bird', 'apple-dark', 'harbour-night']) {
  test(`${theme}: on every page iOS finds the solid header at the top, so it never blurs it`, async ({ page }) => {
    await boot(page, { theme, route: 'home' });
    for (const route of PAGES) {
      await page.evaluate((r) => (location.hash = r), route);
      await expect(page.locator(`.page[data-page="${route}"]`)).toBeVisible();
      await expect(page.locator('.page.leaving')).toHaveCount(0);
      const edge = await topEdge(page);
      expect(edge.ghosts, route).toEqual([]);
      expect(edge.box, route).toContain('app-header');
      expect(edge.qualifies, route).toBe(true);
    }
  });
}

test('Get started and the monthly review are found too, not blurred', async ({ page }) => {
  await boot(page, { data: 'none' });
  let edge = await topEdge(page);
  expect(edge).toMatchObject({ ghosts: [], box: expect.stringContaining('setup'), qualifies: true });

  const review = await page.context().newPage();
  await boot(review, { state: reviewState({ over: true }), review: true });
  await expect(review.locator('.review')).toBeVisible();
  edge = await topEdge(review);
  expect(edge).toMatchObject({ ghosts: [], box: expect.stringContaining('review'), qualifies: true });
});

test('the loading screen is found while it is up, and the header once it has gone', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(stateFor('sample', 'harbour-night'))]);
  await page.goto('/budget-bird/');
  let edge = await topEdge(page);
  expect(edge).toMatchObject({ ghosts: [], box: 'splash', qualifies: true });
  // Removed, not only faded: iOS keeps a faded box's colour until it is gone.
  await page.locator('#splash').waitFor({ state: 'detached' });
  edge = await topEdge(page);
  expect(edge).toMatchObject({ ghosts: [], box: expect.stringContaining('app-header'), qualifies: true });
});

test('the 404 and privacy pages have a solid strip at the top for iOS to find', async ({ page }) => {
  for (const path of ['privacy.html', 'no/such/page']) {
    await page.goto(`/budget-bird/${path}`);
    const edge = await topEdge(page);
    expect(edge, path).toMatchObject({ ghosts: [], box: 'top-edge', qualifies: true });
    const page_ = await page.evaluate(() => {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'background: var(--page)' }));
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    });
    expect(edge.colour, path).toBe(page_);
  }
});

test('with a sheet open, iOS finds a strip the colour of the darkened page, not the light header', async ({ page }) => {
  // Max saw the status bar stay light above a page darkened by the Spend sheet (2026-12-15).
  for (const theme of ['budget-bird', 'harbour-night']) {
    const p = await page.context().newPage();
    await boot(p, { theme });
    await p.locator('#dock').getByRole('button', { name: 'Spend', exact: true }).click();
    await p.waitForTimeout(800);
    const edge = await topEdge(p);
    expect(edge, theme).toMatchObject({ ghosts: [], box: 'sheet-edge', qualifies: true });
    // On screen, the strip and the darkened header just under it are the same colour (the grain aside).
    const shot = await p.screenshot({ clip: { x: 200, y: 2, width: 120, height: 30 } }); // between the title and the gear
    const px = await p.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
      c.drawImage(img, 0, 0);
      const mean = (y0, y1) => {
        const d = c.getImageData(0, y0, img.width, y1 - y0).data;
        const s = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k];
        return s.map((v) => v / (d.length / 4));
      };
      const k = img.height / 30;
      return { strip: mean(0, Math.floor(8 * k)), header: mean(Math.ceil(16 * k), img.height) };
    }, shot.toString('base64'));
    for (let i = 0; i < 3; i++) expect(Math.abs(px.strip[i] - px.header[i]), `${theme} channel ${i}`).toBeLessThan(6);
    // Closed: the header is found again.
    await p.keyboard.press('Escape');
    await expect(p.locator('dialog.sheet-host')).toHaveCount(0);
    expect(await topEdge(p)).toMatchObject({ box: expect.stringContaining('app-header'), qualifies: true });
    await p.close();
  }
});
