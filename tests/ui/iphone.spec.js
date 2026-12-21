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
  await settle(page, 700); // it glides there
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
  await settle(page, 700);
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

/* ---------- Round two (2026-12-15, afternoon) ---------- */

test('Money owed with nothing owed is just the bird; with something owed, the totals come back', async ({ page }) => {
  await boot(page, { route: 'owed', data: 'empty' });
  const owed = page.locator('section[data-page=owed]');
  await expect(owed.locator('.empty-bird')).toBeVisible();
  await expect(owed.locator('.summary')).toHaveCount(0);
  await page.locator('#dock').getByRole('button', { name: 'I owe someone' }).click();
  await settle(page);
  await sheet(page).getByLabel('Who', { exact: true }).fill('Mum');
  await sheet(page).locator('.amount-field input').fill('20');
  await sheet(page).getByRole('button', { name: 'Add' }).click();
  await expect(owed.locator('.summary')).toContainText('You owe');
});

test('the page never draws a focus ring when focus falls back to it (the black line across Money owed)', async ({ page }) => {
  await boot(page, { route: 'owed' });
  const ring = await page.evaluate(() => {
    const main = document.getElementById('main');
    main.focus();
    return getComputedStyle(main).outlineStyle;
  });
  expect(ring).toBe('none');
});

test('a page that fits has no rubber band, a sheet’s body never hands its scroll on', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('none');
  await openSpend(page);
  expect(await sheet(page).locator('.sheet-body').evaluate((b) => getComputedStyle(b).overscrollBehaviorY)).toBe('contain');
});

test('with a sheet open, a drag moves only what can scroll; the rest of the screen stays put', async ({ page }) => {
  await boot(page, { route: 'goals' });
  await page.locator('section[data-page=goals]').getByRole('button', { name: /goal/i }).first().click();
  await settle(page);
  const result = await page.evaluate(() => {
    try {
      new Touch({ identifier: 0, target: document.body, clientX: 0, clientY: 0 });
    } catch {
      return null;
    }
    const drag = (el, from, to) => {
      const t = (y) => new Touch({ identifier: 1, target: el, clientX: 200, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(from)], bubbles: true, cancelable: true }));
      const move = new TouchEvent('touchmove', { touches: [t(to)], bubbles: true, cancelable: true });
      el.dispatchEvent(move);
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true, cancelable: true }));
      return move.defaultPrevented;
    };
    const dlg = document.querySelector('dialog[open]');
    return { title: drag(dlg.querySelector('.sheet-title'), 300, 200), scrim: drag(dlg.querySelector('.sheet-scrim'), 100, 300) };
  });
  test.skip(result === null, 'Touch can’t be made by script in this browser');
  expect(result).toEqual({ title: true, scrim: true });
  // Closed: the page scrolls again under a finger.
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.sheet-host')).toHaveCount(0);
  const free = await page.evaluate(() => {
    const t = (y) => new Touch({ identifier: 2, target: document.body, clientX: 200, clientY: y });
    document.body.dispatchEvent(new TouchEvent('touchstart', { touches: [t(400)], bubbles: true, cancelable: true }));
    const move = new TouchEvent('touchmove', { touches: [t(300)], bubbles: true, cancelable: true });
    document.body.dispatchEvent(move);
    return move.defaultPrevented;
  });
  expect(free).toBe(false);
});

test('the keyboard moves a sheet with a glide, not a jump, both ways', async ({ page }) => {
  await fakeKeyboard(page);
  await boot(page, { route: 'budgets' });
  await page.locator('section[data-page=budgets]').getByRole('button', { name: 'New bill' }).click();
  await settle(page);
  const panel = sheet(page).locator('.sheet');
  for (const [k, p] of [
    [364, 0],
    [0, 0],
  ]) {
    // The same frame the keyboard moves, the sheet's top is still where it was; then it glides.
    const [before, same] = await page.evaluate(([k, p]) => {
      const el = document.querySelector('dialog[open] .sheet');
      const a = el.getBoundingClientRect().top;
      window.__kb(k, p);
      return [a, el.getBoundingClientRect().top];
    }, [k, p]);
    expect(Math.abs(same - before)).toBeLessThan(1);
    const mid = await page.evaluate(() => new Promise((r) => setTimeout(() => r(document.querySelector('dialog[open] .sheet').getBoundingClientRect().top), 90)));
    await settle(page, 600);
    const after = (await panel.boundingBox()).y;
    expect(Math.abs(after - before)).toBeGreaterThan(40);
    // Part of the way there at 90ms: moving, not waiting and then snapping.
    expect(Math.min(before, after) < mid && mid < Math.max(before, after)).toBe(true);
  }
});

// Max's screenshot (2026-12-22): after adding, the Spend sheet sat as a strip over the tab bar.
// With the keyboard up it was short; it measured its slide then, and grew back as the keyboard went.
for (const late of [0, 150, 400]) {
  test(`a sheet closing as the keyboard goes slides wholly off the screen (keyboard gone after ${late}ms)`, async ({ page }) => {
    await fakeKeyboard(page);
    await boot(page);
    await openSpend(page);
    await page.evaluate(() => window.__kb(346, 0));
    await settle(page, 600);
    await sheet(page).locator('.amount-field input').fill('3');
    await page.evaluate((late) => {
      window.__f = [];
      const t0 = performance.now();
      const tick = () => {
        const el = document.querySelector('dialog.sheet-host .sheet');
        if (el) window.__f.push({ t: performance.now() - t0, top: el.getBoundingClientRect().top });
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      // iOS puts the keyboard away as the sheet closes, and says so a moment later.
      document.addEventListener('click', () => setTimeout(() => window.__kb(0, 0), late), { capture: true, once: true });
    }, late);
    await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await settle(page, 1600);
    const frames = await page.evaluate(() => window.__f);
    expect(await page.locator('dialog.sheet-host').count()).toBe(0);
    // It never stops on screen: the last frame drawn before it went was below the bottom edge…
    expect(frames.at(-1).top).toBeGreaterThanOrEqual(page.viewportSize().height);
    // …and it only ever moved down.
    for (let i = 1; i < frames.length; i++) expect(frames[i].top).toBeGreaterThanOrEqual(frames[i - 1].top - 0.5);
  });
}

test('the Filter sheet keeps one height whichever type is picked', async ({ page }) => {
  await boot(page, { route: 'activity' });
  await page.locator('#dock').getByRole('button', { name: /^Filter/ }).click();
  await settle(page);
  const panel = sheet(page).locator('.sheet');
  const heights = [];
  for (const type of ['All', 'Spending', 'Income', 'Goals', 'Owed']) {
    await sheet(page).getByRole('button', { name: type, exact: true }).click();
    heights.push(Math.round((await panel.boundingBox()).height));
  }
  expect(new Set(heights).size).toBe(1);
});

test('Home shows an eye beside Available to spend; a tap on it hides the amounts, and it crosses out', async ({ page }) => {
  await boot(page);
  const label = page.locator('section[data-page=home] .hero-label');
  await expect(label.locator('use')).toHaveAttribute('href', '#i-eye');
  await label.locator('.hero-eye').click();
  await expect(page.locator('section[data-page=home] .hero-figure')).toHaveAttribute('aria-pressed', 'true');
  await expect(label.locator('use')).toHaveAttribute('href', '#i-eye-off');
});

test('milestones are a checklist: reached first, ticked; the rest say how far along they are', async ({ page }) => {
  await boot(page, { route: 'insights' });
  await page.getByRole('button', { name: 'Habits' }).click();
  const section = page.locator('section.section', { has: page.getByRole('heading', { name: 'Milestones' }) });
  const rows = section.locator('.milestone');
  await expect(rows).toHaveCount(8);
  const done = await section.locator('.milestone.done').count();
  await expect(section.locator('.section-count')).toHaveText(`${done} of 8`);
  // Every reached one comes before every one still to come.
  const order = await rows.evaluateAll((els) => els.map((e) => e.classList.contains('done')));
  expect(order).toEqual([...order].sort((a, b) => b - a));
  await expect(section.locator('.milestone', { hasText: '100 entries' })).toBeVisible();
  for (const text of await section.locator('.milestone:not(.done) .row-figure').allTextContents()) expect(text).toMatch(/^(Not yet|\d+ of \d+)$/);
});

test('an empty state’s words are centred under the bird', async ({ page }) => {
  await boot(page, { route: 'owed', data: 'empty' });
  expect(await page.locator('.empty-bird figcaption').evaluate((f) => getComputedStyle(f).textAlign)).toBe('center');
});

test('Split with others fills the Spend sheet without making it jump taller', async ({ page }) => {
  await boot(page);
  await openSpend(page);
  const panel = sheet(page).locator('.sheet');
  const before = await panel.boundingBox();
  await sheet(page).getByRole('switch', { name: 'Split with others' }).click();
  await settle(page, 300);
  const after = await panel.boundingBox();
  expect(Math.round(after.y)).toBe(Math.round(before.y));
  expect(Math.round(after.height)).toBe(Math.round(before.height));
});
