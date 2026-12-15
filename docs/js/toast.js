// Short messages just above the tab bar: Undo after a change, success with an ink check that
// draws itself, and budget alerts. A toast springs up (a fade with Reduce Motion), waits for
// the bird if one is flying (its counts and the toast start on the coin's frame), can be
// swiped down, and closes by itself after 4s, or 6s when it offers Undo. While a keyboard
// focus or a mouse is on it, it waits, so Undo is never taken away mid-reach.
import { h } from './dom.js';
import { createSpring } from './spring.js';
import { reduced, onNextFrame, inkCheck, MS, SPRING } from './motion.js';

const region = () => document.getElementById('toasts');
const live = new Map(); // kind -> { el, hide }
const RISE = 18; // px it springs up from

/** showToast(text, { action: { label, run, keep }, kind, check, withSound, stay, onHidden })
 *  → { hide }. stay: it waits until used or swiped away. keep: the action leaves it up (its
 *  run decides). onHidden(byUser) when it goes. */
export function showToast(text, { action, kind = 'note', check = false, withSound, stay = false, onHidden } = {}) {
  live.get(kind)?.hide(true);
  const msg = h('p', text);
  const el = h('div.toast', { class: check ? 'with-check' : '' }, check ? inkCheck('ink-check toast-check') : null, msg);
  if (action) {
    el.append(
      h('button', { type: 'button', onclick: () => { action.run(); if (!action.keep) hide(); } }, action.label),
    );
  }
  const quiet = reduced();
  let drag = 0; // px pulled down by a finger
  const draw = (x) => {
    el.style.opacity = String(Math.max(0, Math.min(1, x)));
    if (!quiet) el.style.transform = `translateY(${((1 - x) * RISE + drag).toFixed(2)}px)`;
  };
  const p = createSpring(0, {
    response: SPRING.toast,
    onUpdate: draw,
    onRest: (x) => {
      if (x === 0) el.remove();
    },
  });
  p.set(0);
  let timer = 0;
  let gone = false;
  function hide(now = false, byUser = false) {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    if (live.get(kind)?.el === el) live.delete(kind);
    onHidden?.(byUser);
    if (now) return el.remove();
    p.to(0);
  }
  const wait = () => {
    clearTimeout(timer);
    if (!stay) timer = setTimeout(hide, action ? MS.toastUndo : MS.toast);
  };

  // Swipe down to dismiss: it follows the finger, and goes if pulled far or fast enough.
  let start = null;
  el.addEventListener('pointerdown', (e) => {
    clearTimeout(timer);
    if (e.target.closest('button') || quiet) return;
    start = { y: e.clientY, t: e.timeStamp, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dy = e.clientY - start.y;
    drag = dy > 0 ? dy : dy / 4;
    draw(p.value);
  });
  const release = (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dy = e.clientY - start.y;
    const v = (dy / Math.max(1, e.timeStamp - start.t)) * 1000;
    start = null;
    if (dy > 24 || v > 400) {
      drag = Math.max(0, dy);
      return hide(false, true);
    }
    const back = createSpring(drag, { response: SPRING.toast, onUpdate: (d) => { drag = d; draw(p.value); } });
    back.to(0);
    wait();
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  let held = 0; // focus and hover each hold it open
  const hold = () => {
    held++;
    clearTimeout(timer);
  };
  const letGo = () => {
    held = Math.max(0, held - 1);
    if (!held && !gone) wait();
  };
  el.addEventListener('focusin', hold);
  el.addEventListener('focusout', letGo);
  el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && hold());
  el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && letGo());

  // Hidden (not just transparent) until it shows, so a waiting toast never catches a tap.
  el.style.visibility = 'hidden';
  region().append(el);
  live.set(kind, { el, hide });
  // Held with the counts while the bird flies; otherwise on the next frame, with any sound.
  onNextFrame(() => {
    if (gone) return;
    el.style.visibility = '';
    p.to(1);
    if (check) requestAnimationFrame(() => el.classList.add('drawn'));
    withSound?.();
    if (!held) wait();
  });
  return { hide };
}
