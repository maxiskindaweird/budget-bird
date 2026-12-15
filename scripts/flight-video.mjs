// Checkpoint D: the three wing poses beside the logo (56px and 200px), and a video of the bird
// flying in each theme: a quick spend from the Spend sheet (it picks a coin up from Available to spend), then
// income from the sheet (it flies in from the edge and drops one in). Needs the test server:
//   npm run serve   (in another terminal), then   node scripts/flight-video.mjs
// Videos are Chromium's screencast at 2×, joined with ffmpeg into MP4 (QuickTime plays it).
// Output: .impeccable/screenshots/checkpoint-d/
import { chromium } from '@playwright/test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { sampleState } from '../tests/fixtures/sample.js';

const BASE = 'http://localhost:4319';
const OUT = new URL('../.impeccable/screenshots/checkpoint-d/', import.meta.url).pathname;
const THEMES = ['budget-bird', 'apple-dark', 'harbour-night'];
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

// The poses, on the light page and on a dark one.
for (const [name, hash] of [['poses', ''], ['poses-dark', '#dark']]) {
  const page = await browser.newPage({ viewport: { width: 980, height: 420 }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/__test__/poses.html${hash}`);
  await page.waitForSelector('body[data-ready]');
  await page.screenshot({ path: `${OUT}${name}.png` });
  await page.close();
}

for (const theme of THEMES) {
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

  // Chromium's screencast gives every painted frame at 2×, with its time.
  const dir = `${OUT}frames-${theme}/`;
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
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  await page.waitForTimeout(900);
  await page.locator('dialog[open] .preset-slot .chip').first().click();
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Income', exact: true }).click();
  await page.waitForTimeout(500);
  await page.locator('.amount-field input').fill('50');
  await page.waitForTimeout(400);
  await page.locator('.sheet-foot').getByRole('button', { name: 'Add' }).click();
  await page.waitForTimeout(2200);
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  await Promise.all(writes);

  // Each frame shown until the next one; the last for a moment.
  const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.t ?? f.t + 0.5) - f.t).toFixed(4)}`);
  list.push(`file '${frames.at(-1).file}'`);
  await writeFile(`${dir}list.txt`, list.join('\n'));
  const out = `${OUT}flight-${theme}.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}list.txt`, '-fps_mode', 'cfr', '-r', '60', '-vf', 'scale=780:1688:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', out]);
  await rm(dir, { recursive: true, force: true });
  console.log(`${theme}: ${frames.length} frames`);
}
await browser.close();
console.log(`Saved to ${OUT}`);
