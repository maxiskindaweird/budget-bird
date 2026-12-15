// The monthly review on video (MONTHLY-REVIEW.md §7): 390×844 in the Budget Bird theme, as Safari
// on iPhone, opening by itself on the first launch after November ended, a month where Transport
// and Fun went over their limits. It plays through: the page fades in, the total counts up, the
// slices draw clockwise, the rows rise in, the overspent amounts turn money-out, the bird lands
// and speaks. Then Adjust limits opens Budgets.
// Needs the test server:   npm run serve   (in another terminal), then   node scripts/review-video.mjs
// A soft grey dot marks each tap. It is drawn by this script for the video only, never by the app.
// Output: .impeccable/screenshots/checkpoint-review/review-over.mp4
import { chromium } from '@playwright/test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { reviewState } from '../tests/fixtures/review.js';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-review/', import.meta.url).pathname;
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, userAgent: IPHONE_SAFARI });
await ctx.addInitScript(() => {
  addEventListener(
    'pointerdown',
    (e) => {
      const dot = document.createElement('div');
      dot.popover = 'manual';
      dot.setAttribute('aria-hidden', 'true');
      Object.assign(dot.style, {
        position: 'fixed', inset: 'auto', margin: '0', padding: '0', border: '0',
        left: `${e.clientX - 18}px`, top: `${e.clientY - 18}px`, width: '36px', height: '36px',
        borderRadius: '50%', background: 'rgba(30, 40, 55, 0.22)', pointerEvents: 'none',
      });
      document.body.append(dot);
      dot.showPopover();
      dot.animate([{ opacity: 1, transform: 'scale(0.6)' }, { opacity: 0, transform: 'scale(1.15)' }], { duration: 450, easing: 'ease-out' }).finished.then(() => dot.remove());
    },
    { capture: true },
  );
  // When the review first shows (wall-clock ms), so the video starts there.
  new MutationObserver((_, mo) => {
    if (!document.querySelector('.review')) return;
    window.__reviewAt = performance.timeOrigin + performance.now();
    mo.disconnect();
  }).observe(document, { childList: true, subtree: true });
});
const state = reviewState({ over: true });
state.ui.bannerDone = true;
await ctx.addInitScript((text) => {
  if (sessionStorage.getItem('__seeded')) return;
  sessionStorage.setItem('__seeded', '1');
  localStorage.setItem('budgetbird.state.v1', text);
}, JSON.stringify(state));
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-11T10:00:00'));

const dir = `${OUT}frames-review/`;
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const cdp = await ctx.newCDPSession(page);
const frames = [];
const writes = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  const file = `${dir}${String(frames.length).padStart(5, '0')}.jpg`;
  frames.push({ file, t: metadata.timestamp });
  writes.push(writeFile(file, Buffer.from(data, 'base64')));
});
await page.goto('about:blank');
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });
await page.goto(`${BASE}/budget-bird/#home`);

const pause = (ms) => page.waitForTimeout(ms);
await page.locator('.review-bubble').waitFor();
await page.waitForFunction(() => getComputedStyle(document.querySelector('.review-bubble')).opacity === '1', null, { timeout: 10000 });
await pause(2600); // time to read it
const adjust = await page.getByRole('button', { name: 'Adjust limits' }).boundingBox();
await page.mouse.move(adjust.x + adjust.width / 2, adjust.y + adjust.height / 2);
await page.mouse.down();
await pause(90);
await page.mouse.up();
await pause(1800);
const startedAt = (await page.evaluate(() => window.__reviewAt)) / 1000;
const stoppedAt = Date.now() / 1000;

await cdp.send('Page.stopScreencast');
await ctx.close();
await browser.close();
await Promise.all(writes);

// From just before the review first shows.
const kept = frames.filter((f) => f.t >= startedAt - 0.1);
// A still page sends no frames: the last one holds until the recording stopped.
const list = kept.map((f, i) => `file '${f.file}'\nduration ${((kept[i + 1]?.t ?? Math.max(stoppedAt, f.t + 0.5)) - f.t).toFixed(4)}`);
list.push(`file '${kept.at(-1).file}'`);
await writeFile(`${dir}list.txt`, list.join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}list.txt`, '-fps_mode', 'cfr', '-r', '60', '-vf', 'scale=780:1688:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', `${OUT}review-over.mp4`]);
await rm(dir, { recursive: true, force: true });
console.log(`review-over: ${kept.length} frames, ${(kept.at(-1).t - kept[0].t).toFixed(1)}s`);
