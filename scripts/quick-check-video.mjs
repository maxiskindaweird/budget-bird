// Checkpoint for QUICK-SPEND-AND-BIRD-CHECK.md: Home and the Spend sheet in each theme at
// 390×844, and a video of the bird check (Budget Bird theme): Cancel once, then Spend anyway.
// Needs the test server:   npm run serve   (in another terminal), then   node scripts/quick-check-video.mjs
// The video is Chromium's screencast at 2×, joined with ffmpeg into MP4 (QuickTime plays it).
// Output: .impeccable/screenshots/checkpoint-quick/
import { chromium } from '@playwright/test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { sampleState } from '../tests/fixtures/sample.js';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-quick/', import.meta.url).pathname;
const THEMES = ['budget-bird', 'apple-dark', 'harbour-night'];
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

async function open(theme) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const state = sampleState('2026-12-11');
  state.settings.theme = theme;
  state.ui.bannerDone = true;
  await ctx.addInitScript((text) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('budgetbird.state.v1', text);
  }, JSON.stringify(state));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-11T10:00:00'));
  await page.goto(`${BASE}/budget-bird/#home`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  return { ctx, page };
}

// Home and the Spend sheet, in each theme.
for (const theme of THEMES) {
  const { ctx, page } = await open(theme);
  await page.screenshot({ path: `${OUT}home-${theme}.png` });
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.waitForTimeout(900);
  await page.locator('dialog[open] .amount-field input').blur();
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT}spend-sheet-${theme}.png` });
  await ctx.close();
}

// The bird check: HK$600 on Food, which has HK$547 left this month.
{
  const { ctx, page } = await open('budget-bird');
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
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.waitForTimeout(800);
  await page.locator('dialog[open] .amount-field input').pressSequentially('600', { delay: 90 });
  await page.getByLabel('Name').pressSequentially('Rice cooker', { delay: 45 });
  await page.waitForTimeout(400);
  const add = page.locator('dialog.sheet-host[open] .sheet-foot .btn.primary');
  await add.click();
  await page.locator('dialog.bird-check[data-shown]').waitFor();
  await page.waitForTimeout(2200);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(1500);
  await add.click();
  await page.locator('dialog.bird-check[data-shown]').waitFor();
  await page.waitForTimeout(2200);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Spend anyway' }).click();
  await page.waitForTimeout(2400);
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  await Promise.all(writes);

  const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.t ?? f.t + 0.5) - f.t).toFixed(4)}`);
  list.push(`file '${frames.at(-1).file}'`);
  await writeFile(`${dir}list.txt`, list.join('\n'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}list.txt`, '-fps_mode', 'cfr', '-r', '60', '-vf', 'scale=780:1688:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', `${OUT}bird-check.mp4`]);
  await rm(dir, { recursive: true, force: true });
  console.log(`bird-check: ${frames.length} frames`);
}
await browser.close();
console.log(`Saved to ${OUT}`);
