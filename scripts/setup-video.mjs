// Get started's motion, on video: 390×844 in the Budget Bird theme, as Safari on iPhone with
// nothing saved. Through every step: the pages slide in from the side they come from, the bubble
// types its words, and the bird shrinks and flies when its place changes (into the steps, out
// to the tour, and back again with Back).
// Needs the test server:   npm run serve   (in another terminal), then   node scripts/setup-video.mjs
// A soft grey dot marks each tap. It is drawn by this script for the video only, never by the app.
// Output: .impeccable/screenshots/checkpoint-features2/get-started.mp4
import { chromium } from '@playwright/test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-features2/', import.meta.url).pathname;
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
});
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-11T10:00:00'));

const dir = `${OUT}frames-setup/`;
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
await page.goto(`${BASE}/budget-bird/#home`);
await page.evaluate(() => document.fonts.ready);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });

const pause = (ms) => page.waitForTimeout(ms);
const s = page.locator('.setup');
/** Wait for the bubble to finish typing, then a beat to read it. */
const read = async (beat = 700) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 10000 });
  await pause(beat);
};
async function tap(locator, hold = 90) {
  const b = await locator.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await pause(hold);
  await page.mouse.up();
}
const button = (name) => s.getByRole('button', { name, exact: true });

await read(); // Welcome
await tap(button('Start'));
await read(); // Install
await tap(button('Next'));
await read(400); // Currency
await s.getByLabel('Currency').selectOption('HKD');
await pause(500);
await tap(button('Next'));
await read(400); // Starting balance
await s.getByLabel('Money you have now').pressSequentially('520', { delay: 140 });
await pause(500);
await tap(button('Next'));
await read(400); // Month start
await tap(s.getByRole('radio', { name: '15', exact: true }));
await pause(500);
await tap(button('Next'));
await read(400); // Quick spends
await s.getByLabel('Lunch amount').pressSequentially('48', { delay: 140 });
await pause(300);
await s.getByLabel('Bus fare amount').pressSequentially('13', { delay: 140 });
await pause(500);
await tap(button('Next'));
await read(400); // Budgets
await s.getByLabel('Food limit').pressSequentially('1200', { delay: 140 });
await pause(500);
await tap(button('Next'));
await read(); // Look and feel
await tap(button('Next'));
await read(); // Tour 1: the bird flies back to the middle
await tap(button('Next'));
await read(); // Tour 2
await tap(button('Back'));
await read(); // Tour 1 again: the page comes from the left
await tap(button('Back'));
await read(); // Look and feel: the bird flies back to the top
await tap(button('Next'));
await read();
for (let i = 0; i < 3; i++) {
  await tap(button('Next'));
  await read();
}
await tap(button('Done'));
await pause(1600);

await cdp.send('Page.stopScreencast');
await ctx.close();
await browser.close();
await Promise.all(writes);

const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.t ?? f.t + 0.5) - f.t).toFixed(4)}`);
list.push(`file '${frames.at(-1).file}'`);
await writeFile(`${dir}list.txt`, list.join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}list.txt`, '-fps_mode', 'cfr', '-r', '60', '-vf', 'scale=780:1688:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', `${OUT}get-started.mp4`]);
await rm(dir, { recursive: true, force: true });
console.log(`get-started: ${frames.length} frames, ${(frames.at(-1).t - frames[0].t).toFixed(1)}s`);
