// The bird checks when an entry first takes a category over its limit (QUICK-SPEND-AND-BIRD-
// CHECK.md §2, revised 2026-12-15). Nothing is saved yet: the bird flies in, sits above the
// sheet's Save button in the logo's pose, hugging its coin, and says what it would do in a
// speech bubble. Log it saves, and the bird flies off with the coin; Change it saves nothing,
// the bird flies off without it, and the sheet keeps what you typed. The sheet's own buttons
// dim while the bubble is open, so there is only one pair to answer.
// The bubble is an alertdialog inside the sheet, so it holds focus and blocks the taps behind
// it. With Reduce Motion or Bird flights off, the bird and bubble fade in instead: the check
// itself always happens, because it is a confirmation, not decoration.
import { h } from './dom.js';
import { app } from './ctx.js';
import { sit, resit, standDown, isSitting, canFly, SIT } from './flight.js';
import { reduced, MS, EASE_OUT } from './motion.js';
import { sounds } from './sound.js';
import { formatMoney } from './logic/money.js';
import { categoryName } from './logic/categories.js';
import { overCheck, pickMessage, fillMessage } from './logic/overspend.js';

let last = null; // the message shown last time: never the same one twice in a row
let seq = 0;

/** What the bird would ask about this entry, or null (nothing to ask, or asking is off). */
export function overspendFor(entry, before = null) {
  if (app.state.settings.askOver === false) return null;
  return overCheck(app.state, app.bm, entry, before);
}

/** Where the sitting bird goes: on top of the sheet's main button, towards its right end. */
function perchFor(sheet) {
  const r = sheet.dialog.querySelector('.sheet-foot .btn.primary')?.getBoundingClientRect();
  if (!r?.width) return { x: innerWidth - SIT, y: innerHeight * 0.75 };
  return { x: Math.min(innerWidth - SIT / 2 - 8, r.right - 44), y: r.top + 6 - SIT / 2 };
}

/**
 * Ask before an entry goes over its limit.
 *   onSpend(): save it (its commit sends the bird off with the coin)
 *   onCancel(): put the focus back where the person can change things
 */
export function askBeforeOver({ sheet, entry, check, onSpend, onCancel }) {
  if (sheet.dialog.querySelector('dialog.bird-check')) return;
  const index = pickMessage(last);
  last = index;
  const id = `bird-says-${++seq}`;
  const text = fillMessage(index, {
    amount: formatMoney(entry.amount),
    name: entry.name === categoryName(entry.categoryId, app.state) ? null : entry.name,
    category: categoryName(check.categoryId, app.state),
    over: formatMoney(check.over),
  });
  const cancel = h('button.btn.secondary', { type: 'button' }, 'Change it');
  const spend = h('button.btn.primary', { type: 'button' }, 'Log it');
  const bubble = h('div.bubble', h('p.bubble-text', { id }, text), h('div.bubble-actions', cancel, spend));
  const dialog = h('dialog.bird-check', { role: 'alertdialog', aria: { describedby: id, label: 'Over the limit' } }, bubble);
  const foot = sheet.dialog.querySelector('.sheet-foot');

  const quiet = reduced();
  const flyIn = !quiet && app.state.settings.flights !== false && canFly();
  let done = false;

  function place() {
    const p = perchFor(sheet);
    const right = p.x - SIT / 2 - 12;
    const left = Math.max(16, right - 320);
    Object.assign(bubble.style, {
      left: `${left}px`,
      width: `${Math.max(200, right - left)}px`,
      // Its foot sits just above the sheet's buttons, so they stay in sight; the tail points at the bird.
      bottom: `${Math.max(16, innerHeight - (p.y + SIT / 2 - 18))}px`,
    });
  }
  function onViewport() {
    if (done) return;
    place();
    resit();
  }
  function end() {
    if (done) return false;
    done = true;
    window.visualViewport?.removeEventListener('resize', onViewport);
    removeEventListener('resize', onViewport);
    if (dialog.open) dialog.close();
    dialog.remove();
    foot?.classList.remove('waiting');
    return true;
  }

  cancel.addEventListener('click', () => {
    if (!end()) return;
    standDown();
    onCancel?.();
  });
  spend.addEventListener('click', () => {
    if (!end()) return;
    onSpend();
    // Without a flight (Reduce Motion, flights off) the bird is still sitting: it fades away.
    if (isSitting()) standDown();
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    cancel.click();
  });
  // The sheet went another way (Back, a reset): the question goes with it.
  sheet.dialog.addEventListener('close', () => end() && standDown(), { once: true });

  // Blocks the taps behind it at once; the bubble shows when the bird has sat down.
  bubble.style.opacity = '0';
  document.activeElement?.blur?.();
  sheet.dialog.append(dialog);
  dialog.showModal();
  foot?.classList.add('waiting');
  place();
  window.visualViewport?.addEventListener('resize', onViewport);
  addEventListener('resize', onViewport);

  sit(() => perchFor(sheet), {
    flyIn,
    onSat: () => {
      if (done) return;
      place();
      bubble.style.opacity = '';
      bubble.animate(
        quiet ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }],
        { duration: quiet ? MS.quiet : MS.swap, easing: EASE_OUT },
      );
      dialog.dataset.shown = String(Math.round(performance.now()));
      sounds.limit();
    },
  });
}
