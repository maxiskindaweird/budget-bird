// MOTION-PASS.md §4: every micro-interaction has a Reduce Motion fade; the shake comes only with
// invalid input and never makes a sound; Undo puts back the exact cents; a tap during any motion
// (a flight, a closing sheet or menu, a toast) works the first time; amounts are read the way
// people type them (Postel); and an Activity row swipes left to delete, with Undo.
import { test, expect } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';
import { boot, settle, stateFor, saved, openSpend, presetChip } from './boot.js';

const DOCS = new URL('../../docs/', import.meta.url).pathname;

/** Record every Web Animation: the properties its keyframes touch, its length, and what it moved. */
async function recordAnimations(page) {
  await page.addInitScript(() => {
    window.__anims = [];
    const animate = Element.prototype.animate;
    const skip = new Set(['offset', 'easing', 'composite']);
    Element.prototype.animate = function (frames, opts) {
      const a = animate.call(this, frames, opts);
      const props = new Set();
      for (const f of Array.isArray(frames) ? frames : [frames]) for (const k of Object.keys(f || {})) if (!skip.has(k)) props.add(k);
      const cls = typeof this.className === 'string' ? this.className : this.className?.baseVal || '';
      window.__anims.push({ a, props: [...props], duration: typeof opts === 'number' ? opts : opts?.duration ?? 0, cls, tag: this.tagName });
      return a;
    };
  });
}
const anims = (page) => page.evaluate(() => window.__anims.map(({ a, ...r }) => ({ ...r, id: a.id })));
const shakes = async (page) => (await anims(page)).filter((r) => r.id === 'shake').length;

/** Record the tones Web Audio starts. */
async function listenForTones(page) {
  await page.addInitScript(() => {
    window.__tones = [];
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const make = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () {
      const osc = make.call(this);
      const set = osc.frequency.setValueAtTime.bind(osc.frequency);
      osc.frequency.setValueAtTime = (v, t) => {
        window.__tones.push(v);
        return set(v, t);
      };
      return osc;
    };
  });
}
const tones = (page) => page.evaluate(() => window.__tones.length);

/** A state for typing amounts: sounds on, no flights to wait for, no bird asking first. */
function quietState() {
  const s = stateFor();
  s.settings.sound = true;
  s.settings.flights = false;
  s.settings.askOver = false;
  s.ui.bannerDone = true;
  return s;
}
const sheet = (page) => page.locator('dialog[open] .sheet');
const amountIn = (page) => sheet(page).locator('.amount-field input');
const add = (page) => sheet(page).locator('.sheet-foot').getByRole('button', { name: 'Add', exact: true });
const byId = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));

/** Tap at an element's centre with a real pointer (no waiting for it to be ready, unlike click()). */
async function tapAt(page, locator) {
  const b = await locator.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

/** Drag a row left by `dx` with a real pointer, in small steps like a finger; `slow` waits a
 *  frame between steps, so the finger is still when it lets go (no flick). */
async function swipeLeft(page, locator, dx, { slow = false } = {}) {
  const b = await locator.boundingBox();
  const y = b.y + b.height / 2;
  const x = b.x + b.width - 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x - (dx * i) / 12, y + i * 0.3);
    if (slow) await page.waitForTimeout(16);
  }
  if (slow) await page.waitForTimeout(150);
  await page.mouse.up();
}

test.describe('Postel: amounts are read the way people type them', () => {
  for (const [typed, cents] of [
    ['48', 4800],
    ['48.5', 4850],
    ['$48', 4800],
    ['HK$48', 4800],
    ['1,200', 120000],
  ]) {
    test(`"${typed}" is saved as ${cents} cents`, async ({ page }) => {
      await boot(page, { state: quietState() });
      const before = new Set((await saved(page)).entries.map((e) => e.id));
      await openSpend(page);
      await amountIn(page).fill(typed);
      await add(page).click();
      await settle(page, 500);
      const added = (await saved(page)).entries.filter((e) => !before.has(e.id));
      expect(added).toHaveLength(1);
      expect(added[0].amount).toBe(cents);
    });
  }

  test('letters, nothing and zero are refused with the shake and a reason, and nothing is saved', async ({ page }) => {
    await recordAnimations(page);
    await boot(page, { state: quietState() });
    const count = (await saved(page)).entries.length;
    await openSpend(page);
    let n = 0;
    for (const typed of ['abc', '4a8', 'HK$', '', '0', '12.345']) {
      await amountIn(page).fill(typed);
      await add(page).click();
      await expect(sheet(page).locator('.form-error')).toHaveText('Enter an amount.');
      await expect.poll(() => shakes(page)).toBe(++n);
      await expect(sheet(page)).toBeVisible();
    }
    expect((await saved(page)).entries).toHaveLength(count);
  });
});

test.describe('the error shake', () => {
  test('plays only for invalid input, never with a sound, and moves sideways for 300ms', async ({ page, browserName }) => {
    await recordAnimations(page);
    await listenForTones(page);
    await boot(page, { state: quietState() });
    await openSpend(page);
    const quiet = await tones(page);
    await add(page).click(); // empty
    await expect(sheet(page).locator('.form-error')).toHaveText('Enter an amount.');
    await settle(page, 400);
    expect(await shakes(page)).toBe(1);
    expect(await tones(page)).toBe(quiet); // the shake made no sound
    const shake = (await anims(page)).find((r) => r.id === 'shake');
    expect(shake.props).toEqual(['transform']);
    expect(shake.duration).toBe(300);
    expect(shake.cls).toContain('amount-field');
    // A good amount: saved, no shake, and (where Web Audio runs) the save's own tone.
    await amountIn(page).fill('12');
    await add(page).click();
    await settle(page, 600);
    expect(await shakes(page)).toBe(1);
    if (browserName === 'chromium') expect(await tones(page)).toBeGreaterThan(quiet);
  });

  test('more than is available for a goal shakes, with the reason', async ({ page }) => {
    await recordAnimations(page);
    await boot(page, { route: 'goals', state: quietState() });
    await page.locator('section[data-page=goals] button.bar-row', { hasText: 'New headphones' }).click();
    await sheet(page).getByRole('button', { name: 'Put money in' }).click();
    await amountIn(page).fill('5000');
    await sheet(page).locator('.sheet-foot').getByRole('button', { name: 'Put in' }).click();
    await expect(sheet(page).locator('.form-error')).toHaveText('More than you can put in.');
    await expect.poll(() => shakes(page)).toBe(1);
  });

  test('an import that is refused shakes Import backup and says why', async ({ page }) => {
    await recordAnimations(page);
    await listenForTones(page);
    await boot(page, { route: 'settings', state: quietState() });
    const quiet = await tones(page);
    await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(page.locator('.form-error')).toHaveText('This file isn’t a Budget Bird backup.');
    await expect.poll(() => shakes(page)).toBe(1);
    expect((await anims(page)).find((r) => r.id === 'shake').cls).toContain('btn');
    expect(await tones(page)).toBe(quiet);
  });
});

test.describe('swipe to delete, and Undo', () => {
  test('an Activity row swipes left to delete, shows Undo, and Undo puts back the exact cents', async ({ page }) => {
    await boot(page, { route: 'activity', state: quietState() });
    const before = await saved(page);
    const row = page.locator('.feed .swipe').first();
    const name = await row.locator('.row-name').textContent();
    await swipeLeft(page, row.locator('.row'), 260);
    const toast = page.locator('.toast', { hasText: `Deleted ${name}.` });
    await expect(toast).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0); // the swipe never opened the row
    const after = await saved(page);
    expect(after.entries).toHaveLength(before.entries.length - 1);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await settle(page, 500);
    const back = await saved(page);
    expect(byId(back.entries)).toEqual(byId(before.entries));
    expect(byId(back.goalMoves)).toEqual(byId(before.goalMoves));
    await page.getByRole('link', { name: 'Home' }).or(page.locator('nav [data-page=home]')).first().click();
    await expect(page.locator('section[data-page=home] .hero-figure')).toHaveText('HK$2,593.60');
  });

  test('a short swipe springs back and deletes nothing; a plain tap still opens the row', async ({ page }) => {
    await boot(page, { route: 'activity', state: quietState() });
    const count = (await saved(page)).entries.length;
    const row = page.locator('.feed .swipe').first();
    await swipeLeft(page, row.locator('.row'), 60, { slow: true });
    await settle(page, 600);
    expect((await saved(page)).entries).toHaveLength(count);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await row.locator('.row').evaluate((el) => el.style.transform)).toBe('');
    await row.locator('.row').click();
    await expect(sheet(page)).toBeVisible();
  });

  test('a goal move made by hand swipes away too, and Undo restores it', async ({ page }) => {
    await boot(page, { route: 'activity', state: quietState() });
    const before = await saved(page);
    await page.locator('#dock').getByRole('button', { name: /^Filter/ }).click();
    await sheet(page).getByRole('button', { name: 'Goals', exact: true }).click();
    await sheet(page).locator('.sheet-foot').getByRole('button', { name: 'Done' }).click();
    await settle(page, 600);
    const row = page.locator('.feed .swipe').first();
    await expect(row).toBeVisible();
    await swipeLeft(page, row.locator('.row'), 260);
    const toast = page.locator('.toast', { has: page.getByRole('button', { name: 'Undo' }) });
    await expect(toast).toBeVisible();
    expect((await saved(page)).goalMoves).toHaveLength(before.goalMoves.length - 1);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await settle(page, 500);
    expect(byId((await saved(page)).goalMoves)).toEqual(byId(before.goalMoves));
  });

  test('Undo after a quick spend puts Available to spend back to the exact cent', async ({ page }) => {
    await boot(page, { state: quietState() });
    const hero = page.locator('section[data-page=home] .hero-figure');
    await expect(hero).toHaveText('HK$2,593.60');
    const before = await saved(page);
    await openSpend(page);
    await presetChip(page, 'MTR').click();
    await expect(hero).toHaveText('HK$2,581.10');
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(hero).toHaveText('HK$2,593.60');
    expect(byId((await saved(page)).entries)).toEqual(byId(before.entries));
  });
});

test.describe('a tap during any motion works the first time', () => {
  const tab = (page, name) => page.locator('nav').getByRole('link', { name, exact: true }).or(page.locator('nav').getByRole('button', { name, exact: true })).first();

  test('during a flight', async ({ page }) => {
    await boot(page);
    await openSpend(page);
    await presetChip(page, 'Canteen lunch').click();
    await expect(page.locator('.flight-bird')).toBeVisible();
    await tapAt(page, tab(page, 'Goals'));
    await expect(page.locator('section[data-page=goals]')).toBeVisible({ timeout: 400 });
  });

  test('while a sheet slides away after Saved', async ({ page }) => {
    await boot(page, { state: quietState() });
    await openSpend(page);
    await amountIn(page).fill('12');
    await add(page).click();
    // The sheet is still on screen, closing: the tab bar behind it takes the tap.
    await tapAt(page, tab(page, 'Activity'));
    await expect(page.locator('section[data-page=activity]')).toBeVisible({ timeout: 400 });
  });

  test('while the category menu shrinks back', async ({ page }) => {
    await boot(page, { state: quietState() });
    await openSpend(page);
    await sheet(page).locator('.menu-btn').click();
    await page.getByRole('option', { name: 'Transport' }).click();
    await amountIn(page).fill('7');
    // Straight away, while the menu is still closing: Add saves at once.
    const count = (await saved(page)).entries.length;
    await tapAt(page, add(page));
    await expect.poll(async () => (await saved(page)).entries.length, { timeout: 600 }).toBe(count + 1);
  });

  test('while a toast springs up, and while a tab slides in', async ({ page }) => {
    await boot(page, { state: quietState() });
    await openSpend(page);
    await presetChip(page, 'MTR').click(); // flights are off: the Undo toast springs up at once
    await tapAt(page, tab(page, 'Budgets'));
    await tapAt(page, tab(page, 'Goals'));
    await expect(page.locator('section[data-page=goals]')).toBeVisible({ timeout: 400 });
  });
});

test.describe('Reduce Motion: every micro-interaction becomes a plain fade', () => {
  test.use({ reducedMotion: 'reduce' });

  test('shake, dissolve, Saved, the menu, the count, icon swaps, the toast and the checks', async ({ page }) => {
    await recordAnimations(page);
    await page.addInitScript(() => {
      // Any inline transform on a micro-interaction's element would be movement, not a fade.
      window.__moved = [];
      new MutationObserver((list) => {
        for (const m of list) {
          const el = m.target;
          if (!el.style?.transform || el.style.transform === 'none') continue;
          if (el.closest?.('.menu, .toast, .amount-field, .sheet-foot, .icon-swap, .row-figure, .hero-figure, .check-row')) window.__moved.push(el.className);
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
    const s = quietState();
    s.settings.flights = true; // Reduce Motion alone keeps the bird home
    await boot(page, { state: s });
    await openSpend(page);
    // Dissolve: the clear button.
    await amountIn(page).fill('123');
    await sheet(page).getByRole('button', { name: 'Clear amount' }).click();
    await expect(amountIn(page)).toHaveValue('');
    // Shake.
    await add(page).click();
    await expect(sheet(page).locator('.form-error')).toHaveText('Enter an amount.');
    // The menu.
    await sheet(page).locator('.menu-btn').click();
    await page.getByRole('option', { name: 'Transport' }).click();
    // Saved, then the count on Home and the toast.
    await amountIn(page).fill('12');
    await add(page).click();
    await settle(page, 600);
    await expect(page.locator('section[data-page=home] .hero-figure')).toHaveText('HK$2,581.60');
    // Icon swap, Exported, and the success check (no drawing).
    await page.goto('/budget-bird/#settings');
    await settle(page, 400);
    await page.getByRole('switch', { name: 'Sounds' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up now' }).click()]);
    expect(download).toBeTruthy();
    const check = page.locator('.toast .ink-check path');
    await expect(check).toBeVisible();
    expect(await check.evaluate((p) => [getComputedStyle(p).strokeDashoffset, getComputedStyle(p).transitionDuration])).toEqual(['0px', '0s']);
    // A filter checkbox: the check is there at once.
    await page.goto('/budget-bird/#activity');
    await settle(page, 400);
    await page.locator('#dock').getByRole('button', { name: /^Filter/ }).click();
    await sheet(page).getByRole('button', { name: 'Spending', exact: true }).click();
    await sheet(page).getByRole('checkbox', { name: 'Food' }).check();
    const box = sheet(page).locator('.check-row', { hasText: 'Food' }).locator('.ink-check path');
    expect(await box.evaluate((p) => [getComputedStyle(p).strokeDashoffset, getComputedStyle(p).transitionDuration])).toEqual(['0px', '0s']);

    const list = await anims(page);
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) {
      expect(r.props, `${r.tag}.${r.cls}`).toEqual(['opacity']);
      expect(r.duration, `${r.tag}.${r.cls}`).toBeLessThanOrEqual(150);
    }
    expect(await page.evaluate(() => window.__moved)).toEqual([]);
    await expect(page.locator('.flight-bird')).toBeHidden();
  });
});

test.describe('one place for timings', () => {
  test('CSS uses only the --t-* times from motion.js, and animates only transform, opacity and stroke-dashoffset', async ({ browserName }) => {
    test.skip(browserName !== 'chromium', 'reads files: once is enough');
    const css = await readFile(`${DOCS}css/app.css`, 'utf8');
    const decls = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(transition|animation)[a-z-]*\s*:\s*([^;]+);/g)];
    expect(decls.length).toBeGreaterThan(0);
    for (const [, kind, value] of decls) {
      expect(value, value).not.toMatch(/\b\d+(\.\d+)?m?s\b/);
      if (kind === 'transition' && value.trim() !== 'none') {
        for (const part of value.split(',')) {
          const prop = part.trim().split(/\s+/)[0];
          expect(['transform', 'opacity', 'stroke-dashoffset', 'none'], value).toContain(prop);
        }
      }
    }
    expect(css).not.toMatch(/@keyframes/);
  });

  test('JavaScript takes every duration from MS in motion.js', async ({ browserName }) => {
    test.skip(browserName !== 'chromium', 'reads files: once is enough');
    const files = [];
    const walk = async (dir) => {
      for (const d of await readdir(dir, { withFileTypes: true })) {
        if (d.isDirectory()) await walk(`${dir}${d.name}/`);
        else if (d.name.endsWith('.js')) files.push(`${dir}${d.name}`);
      }
    };
    await walk(`${DOCS}js/`);
    for (const f of files) {
      if (f.endsWith('/motion.js')) continue;
      const src = (await readFile(f, 'utf8')).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/duration\s*:\s*\d/);
      expect(src, f).not.toMatch(/\d+ms\b/);
      // Timers that pace motion use MS; the one literal is a download link's lifetime.
      for (const m of src.matchAll(/setTimeout\([^;]*?,\s*(\d+)\s*\)/g)) expect(f.endsWith('/platform.js') && m[1] === '30000', `${f}: ${m[0]}`).toBe(true);
    }
  });
});
