// Checkpoint for MOTION-PASS.md §5: one video at 390×844 in the Budget Bird theme, running
// through, in order: save income, save spending, Mark as paid, an invalid amount, clearing the
// amount, the category picker, delete with Undo, the filter checkboxes, and Export backup.
// Needs the test server:   npm run serve   (in another terminal), then   node scripts/motion-video.mjs
// The video is Chromium's screencast at 2×, joined with ffmpeg into MP4 (QuickTime plays it).
// A soft grey dot marks each tap. It is drawn by this script for the video only, never by the app.
// Output: .impeccable/screenshots/checkpoint-motion/motion-pass.mp4
import { chromium } from '@playwright/test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { sampleState } from '../tests/fixtures/sample.js';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-motion/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
const state = sampleState('2026-12-11');
state.ui.bannerDone = true;
await ctx.addInitScript((text) => {
  // Downloads instead of the share sheet, so Export backup finishes on its own.
  Object.defineProperty(navigator, 'canShare', { value: undefined });
  if (!sessionStorage.getItem('seeded')) {
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('budgetbird.state.v1', text);
  }
  // The tap marker: a manual popover, so it shows above open sheets too.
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
}, JSON.stringify(state));
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-11T10:00:00'));
await page.goto(`${BASE}/budget-bird/#home`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);

const pause = (ms) => page.waitForTimeout(ms);
const sheet = () => page.locator('dialog.sheet-host[open] .sheet');
const tab = (name) => page.locator('nav.tabs').getByRole('link', { name, exact: true });
/** Tap like a finger: move there, press, hold a beat (so the press shows), let go. */
async function tap(locator, hold = 90) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await pause(hold);
  await page.mouse.up();
}
const type = (locator, text) => locator.pressSequentially(text, { delay: 110 });

const dir = `${OUT}frames/`;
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
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });
await pause(800);

// 1. Save income: Add says "Saved", the sheet goes, the bird brings the coin, the figure counts.
await tap(page.locator('section[data-page=home]').getByRole('button', { name: 'Income', exact: true }));
await pause(700);
await type(sheet().locator('.amount-field input'), '200');
await pause(500);
await tap(sheet().locator('.sheet-foot .btn.primary'));
await pause(2600);

// 2. Save spending.
await tap(page.locator('section[data-page=home]').getByRole('button', { name: 'Spend', exact: true }));
await pause(700);
await type(sheet().locator('.amount-field input'), '36');
await type(page.getByLabel('Name'), 'Noodles');
await pause(400);
await tap(sheet().locator('.sheet-foot .btn.primary'));
await pause(2600);

// 3. Mark as paid: "Paid", the bird's arc, then the toast's check draws itself.
await tap(tab('Insights'));
await pause(700);
await tap(page.locator('#dock').getByRole('button', { name: 'Due', exact: true }));
await pause(700);
await tap(page.locator('button.row', { hasText: 'Phone plan' }).first());
await pause(800);
await tap(sheet().getByRole('button', { name: 'Mark as paid' }));
await pause(3200);

// 4. Invalid amount: the field shakes and says why (no sound).
await tap(tab('Home'));
await pause(700);
await tap(page.locator('section[data-page=home]').getByRole('button', { name: 'Spend', exact: true }));
await pause(800);
await tap(sheet().locator('.sheet-foot .btn.primary'));
await pause(1000);
await type(sheet().locator('.amount-field input'), 'abc');
await pause(300);
await tap(sheet().locator('.sheet-foot .btn.primary'));
await pause(1100);

// 5. Clear the amount: the digits go right to left.
await sheet().locator('.amount-field input').fill('');
await type(sheet().locator('.amount-field input'), '128.50');
await pause(600);
await tap(sheet().getByRole('button', { name: 'Clear amount' }));
await pause(1100);

// 6. The category picker grows out of its button, and shrinks back into it.
await tap(sheet().locator('.menu-btn'));
await pause(1000);
await tap(page.getByRole('option', { name: 'Transport' }));
await pause(1000);
await tap(sheet().locator('.sheet-foot .btn.secondary'));
await pause(900);

// 7. Delete with Undo: swipe the top Activity row left, then Undo.
await tap(tab('Activity'));
await pause(900);
{
  const row = page.locator('.feed .swipe .row').first();
  const b = await row.boundingBox();
  const y = b.y + b.height / 2;
  const x = b.x + b.width - 30;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 22; i++) {
    await page.mouse.move(x - (250 * i) / 22, y + i * 0.2);
    await pause(14);
  }
  await page.mouse.up();
}
await pause(1600);
await tap(page.locator('.toast').getByRole('button', { name: 'Undo' }));
await pause(1600);

// 8. Filter checkboxes: each check draws itself; the Filter icon becomes the count.
await tap(page.locator('#dock').getByRole('button', { name: /^Filter/ }));
await pause(800);
await tap(sheet().getByRole('button', { name: 'Spending', exact: true }));
await pause(600);
await tap(sheet().getByRole('checkbox', { name: 'Food' }));
await pause(600);
await tap(sheet().getByRole('checkbox', { name: 'Transport' }));
await pause(800);
await tap(sheet().locator('.sheet-foot').getByRole('button', { name: 'Done' }));
await pause(1400);

// 9. Export backup: "Exported", and the toast's check draws itself.
await tap(tab('Home'));
await pause(700);
await page.locator('section[data-page=home]').getByRole('button', { name: 'Settings' }).scrollIntoViewIfNeeded();
await pause(500);
await tap(page.locator('section[data-page=home]').getByRole('button', { name: 'Settings' }));
await pause(900);
const exportBtn = page.getByRole('button', { name: 'Back up now' });
await exportBtn.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
await pause(900);
const download = page.waitForEvent('download');
await tap(exportBtn);
await download;
await pause(2600);

await cdp.send('Page.stopScreencast');
await ctx.close();
await browser.close();
await Promise.all(writes);

const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.t ?? f.t + 0.5) - f.t).toFixed(4)}`);
list.push(`file '${frames.at(-1).file}'`);
await writeFile(`${dir}list.txt`, list.join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}list.txt`, '-fps_mode', 'cfr', '-r', '60', '-vf', 'scale=780:1688:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', `${OUT}motion-pass.mp4`]);
await rm(dir, { recursive: true, force: true });
console.log(`motion-pass: ${frames.length} frames, ${(frames.at(-1).t - frames[0].t).toFixed(1)}s`);
console.log(`Saved to ${OUT}`);
