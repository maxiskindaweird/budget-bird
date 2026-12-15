// What Max saw on his iPhone (2026-12-15): Quick spends jumped as it opened; with the keyboard up
// a sheet's top went off the screen and a gap sat under its buttons; "Who do you owe?" wrapped;
// a long press on Spend selected its word; Money owed could only be reached from Settings; and
// Settings had small print under two switches.
import { test, expect } from '@playwright/test';
import { boot, settle, openSpend } from './boot.js';

const sheet = (page) => page.locator('dialog.sheet-host[open]');

/** A stand-in for iOS's visual viewport: __kb(height, pan) brings a keyboard up (0 puts it away). */
async function fakeKeyboard(page) {
  await page.addInitScript(() => {
    const vv = new EventTarget();
    Object.assign(vv, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    window.__kb = (k, pan) => {
      vv.height = innerHeight - k;
      vv.offsetTop = k ? pan : 0;
      vv.dispatchEvent(new Event('resize'));
      vv.dispatchEvent(new Event('scroll'));
    };
  });
}

test('a sheet slides straight up: nothing scrolls it to its first control on the way', async ({ page }) => {
  await boot(page, { route: 'settings' });
  const open = page.getByRole('button', { name: 'Edit quick spends' });
  await open.scrollIntoViewIfNeeded();
  await settle(page, 300);
  await page.evaluate(() => {
    window.__frames = [];
    const t0 = performance.now();
    const tick = () => {
      const panel = document.querySelector('dialog[open] .sheet');
      if (panel) window.__frames.push({ top: panel.getBoundingClientRect().top, scrolled: panel.parentElement.scrollTop });
      if (performance.now() - t0 < 900) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await open.click();
  await settle(page, 1000);
  const frames = await page.evaluate(() => window.__frames);
  const rest = frames.at(-1).top;
  expect(frames.length).toBeGreaterThan(10);
  for (const f of frames) {
    expect(f.scrolled).toBe(0);
    expect(f.top).toBeGreaterThanOrEqual(rest - 1); // never past its resting place, so no snap back
  }
  for (let i = 1; i < frames.length; i++) expect(frames[i].top).toBeLessThanOrEqual(frames[i - 1].top + 0.5);
});

test('with the keyboard up, a sheet sits on it, its top in sight, its field in view, no gap under its buttons', async ({ page }) => {
  await fakeKeyboard(page);
  await boot(page);
  await openSpend(page);
  const panel = sheet(page).locator('.sheet');
  const restBottom = (await panel.boundingBox()).y + (await panel.boundingBox()).height;
  // iOS shrinks the screen for the keyboard and pans it 40px down the page to show the field.
  const [KB, PAN] = [364, 40];
  await page.evaluate(([k, p]) => window.__kb(k, p), [KB, PAN]);
  await settle(page, 100);
  const vh = page.viewportSize().height;
  const box = await panel.boundingBox();
  const safeTop = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0);
  // Its bottom meets the keyboard; on screen, its top is below the status bar.
  expect(Math.round(box.y + box.height)).toBe(vh - KB + PAN);
  expect(box.y - PAN).toBeGreaterThanOrEqual(safeTop + 24 - 0.5);
  // The home indicator is under the keyboard: the footer keeps 12px, no more.
  expect(await sheet(page).locator('.sheet-foot').evaluate((f) => getComputedStyle(f).paddingBottom)).toBe('12px');
  // The amount being typed is in sight inside the sheet.
  const field = await sheet(page).locator('.amount-field').boundingBox();
  const body = await sheet(page).locator('.sheet-body').boundingBox();
  expect(field.y).toBeGreaterThanOrEqual(body.y - 0.5);
  expect(field.y + field.height).toBeLessThanOrEqual(body.y + body.height + 0.5);
  // Keyboard away: back where it was.
  await page.evaluate(() => window.__kb(0, 0));
  await settle(page, 100);
  const after = await panel.boundingBox();
  expect(Math.round(after.y + after.height)).toBe(Math.round(restBottom));
  await expect(panel).not.toHaveClass(/typing/);
});

test('field labels in the money owed sheet and the Spend sheet stay on one line', async ({ page }) => {
  await boot(page, { route: 'owed' });
  await page.getByRole('button', { name: 'I owe someone' }).click();
  await settle(page);
  const oneLine = (scope) =>
    scope.locator('.field > label, .field > .field-label').evaluateAll((els) =>
      els.filter((el) => el.getClientRects().length).map((el) => ({ text: el.textContent, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) })),
    );
  const owe = await oneLine(sheet(page));
  expect(owe.map((l) => l.text)).toContain('Who');
  for (const l of owe) expect(l.lines, l.text).toBe(1);
  await page.keyboard.press('Escape');
  await settle(page);
  await page.getByRole('link', { name: 'Home' }).click();
  await openSpend(page);
  for (const l of await oneLine(sheet(page))) expect(l.lines, l.text).toBe(1);
});

test('pressing Spend, a row or a tab never selects words; typing fields and the privacy page still do', async ({ page }) => {
  await boot(page);
  // What applies: the nearest setting that isn't "auto", from the element up.
  const select = (loc) =>
    loc.evaluate((el) => {
      for (let e = el; e; e = e.parentElement) {
        const v = getComputedStyle(e).userSelect || getComputedStyle(e).webkitUserSelect;
        if (v && v !== 'auto') return v;
      }
      return 'auto';
    });
  expect(await select(page.locator('#dock').getByRole('button', { name: 'Spend', exact: true }))).toBe('none');
  expect(await select(page.getByRole('link', { name: 'Activity' }))).toBe('none');
  await openSpend(page);
  expect(await select(sheet(page).locator('.sheet-title'))).toBe('none');
  expect(await select(sheet(page).locator('.amount-field input'))).toBe('text');
  await page.keyboard.press('Escape');
  await settle(page);
  // A double-click on words selects nothing.
  await page.getByRole('link', { name: 'Activity' }).click();
  await page.locator('section[data-page=activity] .day-head').first().dblclick();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  await page.goto('/budget-bird/privacy.html');
  expect(await select(page.locator('body'))).not.toBe('none');
});

test('Activity ends with Money owed, which opens it; Done comes back to Activity', async ({ page }) => {
  await boot(page, { route: 'activity' });
  const activity = page.locator('section[data-page=activity]');
  const link = activity.getByRole('button', { name: 'Money owed' });
  await expect(link).toBeVisible();
  // Last on the page, after the list.
  expect(await activity.evaluate((s) => s.lastElementChild.matches('.owed-end'))).toBe(true);
  await link.click();
  await expect(page.locator('#page-title')).toHaveText('Money owed');
  await expect(page.getByRole('link', { name: 'Activity' })).toHaveAttribute('aria-current', 'true');
  await page.locator('#dock').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('#page-title')).toHaveText('Activity');
  // Searching shows results only.
  await page.locator('#dock').getByRole('searchbox').fill('lunch');
  await expect(activity.locator('.owed-end')).toHaveCount(0);
});

test('Activity with no entries still leads to Money owed', async ({ page }) => {
  await boot(page, { route: 'activity', data: 'empty' });
  await expect(page.locator('section[data-page=activity]').getByRole('button', { name: 'Money owed' })).toBeVisible();
});

test('Face ID where it can’t work: the switch says why when tapped, and stays off', async ({ page }) => {
  await page.addInitScript(() => {
    window.PublicKeyCredential = undefined;
  });
  await boot(page, { route: 'settings' });
  const lock = page.getByRole('switch', { name: 'Lock with Face ID' });
  await expect(lock).toBeEnabled();
  await lock.click();
  await expect(page.locator('section[data-page=settings] .field-note')).toContainText(['Face ID isn’t available in this browser.']);
  await expect(lock).not.toBeChecked();
});
