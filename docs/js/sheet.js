// Bottom sheets on a native <dialog> (focus trap, Escape, inert page for free).
// A sheet is at most 70% of the screen: its content scrolls inside, and its buttons sit in a
// footer at the bottom, within reach ([Cancel][Save], or Close). There's no X at the top.
// The sheet springs up; drag it down to close. The finger's speed carries into the
// spring, and momentum is projected the way scrolling decelerates. Any motion can be
// grabbed mid-flight. With Reduce Motion the sheet fades instead of sliding.
// The drag handle trails the sheet a little as it moves (follow-through).
import { h } from './dom.js';
import { createSpring } from './spring.js';
import { reduced, SPRING } from './motion.js';

let seq = 0;
const open = new Set();

/** Where a flick would come to rest (Apple's deceleration projection). */
export const project = (v, rate = 0.998) => ((v / 1000) * rate) / (1 - rate);
/** Soft resistance past the top edge. */
export const rubber = (over, dim) => (over * dim * 0.55) / (dim + 0.55 * Math.abs(over));

/* While a sheet is open, a finger moves only what can scroll under it (Max, 2026-12-15: with the
   keyboard up, iOS let the whole screen, sheet and page, be dragged about). A drag on anything
   else, or past the end of a scroller, is held still; a sideways scroller keeps its sideways drags.
   The grabber's drag to close runs on pointer events, which this leaves alone. */
let touch = null;
function scrollerOf(el, axis) {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (!(e instanceof HTMLElement)) continue;
    const cs = getComputedStyle(e);
    if (axis === 'y' && /auto|scroll/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1) return e;
    if (axis === 'x' && /auto|scroll/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) return e;
  }
  return null;
}
document.addEventListener(
  'touchstart',
  (e) => {
    if (!open.size || e.touches.length !== 1) return (touch = null);
    const t = e.touches[0];
    touch = { x: t.clientX, y: t.clientY, down: scrollerOf(e.target, 'y'), across: scrollerOf(e.target, 'x') };
  },
  { passive: true },
);
document.addEventListener(
  'touchmove',
  (e) => {
    if (!open.size || !touch || !e.cancelable) return;
    if (e.touches.length !== 1) return e.preventDefault();
    const t = e.touches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch.x = t.clientX;
    touch.y = t.clientY;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (!touch.across) e.preventDefault();
      return;
    }
    const s = touch.down;
    if (!s) return e.preventDefault();
    const atTop = s.scrollTop <= 0;
    const atEnd = s.scrollTop + s.clientHeight >= s.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atEnd)) e.preventDefault();
  },
  { passive: false },
);

/** The keyboard's height, and the height of the screen left above it. iOS shrinks the visual
 *  viewport for the keyboard, and may also pan it down the page (offsetTop) to show a field. */
function keyboard() {
  const vv = window.visualViewport;
  if (!vv) return { inset: 0, above: null };
  return { inset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)), above: Math.round(vv.height) };
}

/**
 * openSheet({ title, build(body, api), ready(body, api), onClosed }) → api { close(), body, dialog, setTitle(), setFoot() }.
 * build() fills the body and calls api.setFoot() with the bottom buttons; call api.close() after saving,
 * or api.close({ delay: MS.swap }) to let "Saved" show first (the sheet stops taking taps at once).
 * ready() runs once the sheet is on the page, before it is measured to slide up: for sizing it.
 */
export function openSheet({ title, build, ready, onClosed, className = '' }) {
  const id = `sheet-title-${++seq}`;
  const heading = h('h2.sheet-title', { id }, title);
  const grabber = h('span.grabber');
  const grab = h('div.sheet-grab', grabber);
  const head = h('header.sheet-head', heading);
  const body = h('div.sheet-body');
  const foot = h('footer.sheet-foot', { hidden: true });
  const panel = h('div.sheet', { class: className, role: 'document' }, grab, head, body, foot);
  const scrim = h('div.sheet-scrim');
  // Under the status bar: iOS colours the status bar from a solid bar at the top of the screen.
  // The scrim is see-through, so iOS kept the page's light colour above a darkened page. This
  // strip is the scrim's colour laid over the page, made solid, and darkens as the scrim does.
  const edge = h('div.sheet-edge', { aria: { hidden: 'true' } });
  const dialog = h('dialog.sheet-host', { aria: { labelledby: id } }, scrim, edge, panel);

  let height = 1;
  let closing = false;
  let leaving = false; // sliding away (after any delay)
  let finished = false;
  const quiet = reduced();

  const dim = (o) => {
    scrim.style.opacity = String(o);
    edge.style.setProperty('--dim', o.toFixed(3));
  };
  // The sheet's place: y (sliding up, dragged, sliding away) plus a shift that carries it smoothly
  // to where the keyboard has just put it.
  const draw = () => {
    if (quiet) return;
    const at = y.value;
    panel.style.transform = `translate3d(0, ${at + shift.value}px, 0)`;
    dim(Math.max(0, Math.min(1, 1 - at / height)));
    // The handle lags behind the sheet's movement by up to 4px, and catches up as it slows.
    const lag = Math.max(-4, Math.min(4, -(y.velocity || 0) * 0.0025));
    grabber.style.transform = Math.abs(lag) < 0.05 ? '' : `translateY(${lag.toFixed(2)}px)`;
  };
  const fade = (o) => {
    panel.style.opacity = String(o);
    dim(o);
  };

  const y = createSpring(0, {
    response: SPRING.sheet,
    precision: 0.5,
    onUpdate: () => draw(),
    onRest: () => closing && finish(),
  });
  const shift = createSpring(0, { response: SPRING.keyboard, precision: 0.5, onUpdate: () => draw() });
  const opacity = createSpring(0, {
    response: SPRING.fade,
    onUpdate: fade,
    onRest: () => closing && finish(),
  });

  function finish() {
    if (finished) return;
    finished = true;
    window.visualViewport?.removeEventListener('resize', onViewport);
    window.visualViewport?.removeEventListener('scroll', onViewport);
    dialog.close();
    dialog.remove();
    release();
    onClosed?.();
  }

  function release() {
    open.delete(api);
    if (!open.size) document.documentElement.classList.remove('sheet-open');
  }

  function close({ velocity = 0, delay = 0 } = {}) {
    if (closing) return;
    closing = true;
    height = panel.offsetHeight || height;
    dialog.classList.add('closing');
    panel.inert = true;
    // No animation blocks a tap: the dialog closes at once (no longer modal, gone for screen
    // readers), so the page behind takes the very next tap. .closing keeps it painted, letting
    // taps pass through, while it slides away.
    dialog.setAttribute('aria-hidden', 'true');
    if (dialog.open) dialog.close();
    release(); // and the page scrolls again
    const go = () => {
      leaving = true;
      if (quiet) opacity.to(0);
      else y.to(away(), { velocity });
    };
    if (delay) setTimeout(go, delay);
    else go();
  }

  /** How far down from its resting place the sheet must go to be wholly off the screen, as it is
   *  laid out now: its height, plus the keyboard it sits on, plus any gap under it. */
  function away() {
    const rest = panel.getBoundingClientRect().top - (y.value + shift.value);
    return dialog.getBoundingClientRect().bottom - rest + 24;
  }

  // The sheet sits on the keyboard, and is never taller than the screen left above it, so its
  // top stays in sight even when iOS has panned the screen. While the keyboard is up, the gap
  // kept for the home indicator goes, and the field being typed in stays in sight.
  // The keyboard moves it at once (bottom and height are layout), so the jump is taken back with
  // a shift, which then springs to nothing: the sheet glides with the keyboard instead of snapping
  // (Max, 2026-12-15: closing the keyboard on New bill was sudden). The top edge is the one kept
  // still, so the buttons are never left floating above an empty gap.
  function onViewport() {
    const kb = keyboard();
    const before = quiet ? 0 : panel.getBoundingClientRect().top;
    panel.style.setProperty('--kb', `${kb.inset}px`);
    if (kb.above) panel.style.setProperty('--above-kb', `${kb.above}px`);
    panel.classList.toggle('typing', kb.inset > 0);
    if (!quiet) {
      const jump = before - panel.getBoundingClientRect().top;
      if (leaving) {
        // Sliding away as the keyboard goes: the sheet grows back to its full height and drops to
        // the bottom, so the slide is re-aimed to clear the screen as it is now, from where it is.
        // Aimed only at its first size, it stopped short with a strip in sight above the tab bar
        // (Max, 2026-12-22).
        const v = y.velocity;
        height = panel.offsetHeight || height;
        if (Math.abs(jump) > 0.5) y.set(y.value + jump);
        y.to(away(), { velocity: v });
        return;
      }
      if (Math.abs(jump) > 0.5) {
        shift.set(shift.value + jump);
        shift.to(0);
      }
    }
    if (kb.inset > 0) keepFieldInView();
  }

  /** Scroll the sheet's body (never the page) so the focused field clears the edges. */
  function keepFieldInView() {
    const el = document.activeElement;
    if (!el || el === body || !body.contains(el)) return;
    const box = (el.closest('.field, .amount-field, .check') || el).getBoundingClientRect();
    const view = body.getBoundingClientRect();
    if (box.bottom > view.bottom - 8) body.scrollTop += box.bottom - view.bottom + 8;
    else if (box.top < view.top + 8) body.scrollTop -= view.top + 8 - box.top;
  }

  /* ---------- drag to close ---------- */
  let drag = null;
  function down(e) {
    if (e.button > 0 || closing || quiet) return;
    // A press on a control is a tap on that control, never the start of a drag.
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    y.stop();
    height = panel.offsetHeight || height;
    drag = { id: e.pointerId, startY: e.clientY, from: y.value, samples: [[e.timeStamp, e.clientY]], live: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.startY;
    if (!drag.live && Math.abs(dy) < 4) return;
    drag.live = true;
    let next = drag.from + dy;
    if (next < 0) next = rubber(next, height);
    y.set(next);
    drag.samples.push([e.timeStamp, e.clientY]);
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 100) drag.samples.shift();
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const s = drag.samples;
    const [t0, y0] = s[0];
    const [t1, y1] = s[s.length - 1];
    const v = t1 > t0 ? ((y1 - y0) / (t1 - t0)) * 1000 : 0; // px/s
    const wasLive = drag.live;
    drag = null;
    if (!wasLive) return y.to(0);
    const rest = y.value + project(v);
    if (rest > height * 0.5 || v > 900) close({ velocity: v });
    else y.to(0, { velocity: v });
  }
  for (const el of [grab, head]) {
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  scrim.addEventListener('click', () => close());
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });

  const api = {
    dialog,
    body,
    close,
    setTitle: (t) => (heading.textContent = t),
    /** The bottom buttons. One button fills the width; two share it, the last one wider. */
    setFoot(...nodes) {
      const kids = nodes.flat().filter(Boolean);
      foot.replaceChildren(...kids);
      foot.hidden = !kids.length;
      foot.classList.toggle('single', kids.length === 1);
    },
  };

  if (build) build(body, api);
  document.body.append(dialog);
  document.documentElement.classList.add('sheet-open');
  dialog.showModal();
  open.add(api);
  ready?.(body, api);
  height = panel.offsetHeight || 400;

  window.visualViewport?.addEventListener('resize', onViewport);
  window.visualViewport?.addEventListener('scroll', onViewport);

  if (quiet) {
    fade(0);
    opacity.to(1);
  } else {
    y.set(height);
    draw();
    requestAnimationFrame(() => y.to(0));
  }
  return api;
}

export function closeAllSheets() {
  for (const s of [...open]) s.close();
}
