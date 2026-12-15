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

/** The keyboard's height, and the height of the screen left above it. iOS shrinks the visual
 *  viewport for the keyboard, and may also pan it down the page (offsetTop) to show a field. */
function keyboard() {
  const vv = window.visualViewport;
  if (!vv) return { inset: 0, above: null };
  return { inset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)), above: Math.round(vv.height) };
}

/**
 * openSheet({ title, build(body, api), onClosed }) → api { close(), body, dialog, setTitle(), setFoot() }.
 * build() fills the body and calls api.setFoot() with the bottom buttons; call api.close() after saving,
 * or api.close({ delay: MS.swap }) to let "Saved" show first (the sheet stops taking taps at once).
 */
export function openSheet({ title, build, onClosed, className = '' }) {
  const id = `sheet-title-${++seq}`;
  const heading = h('h2.sheet-title', { id }, title);
  const grabber = h('span.grabber');
  const grab = h('div.sheet-grab', grabber);
  const head = h('header.sheet-head', heading);
  const body = h('div.sheet-body');
  const foot = h('footer.sheet-foot', { hidden: true });
  const panel = h('div.sheet', { class: className, role: 'document' }, grab, head, body, foot);
  const scrim = h('div.sheet-scrim');
  const dialog = h('dialog.sheet-host', { aria: { labelledby: id } }, scrim, panel);

  let height = 1;
  let closing = false;
  let finished = false;
  const quiet = reduced();

  const draw = (at) => {
    if (quiet) return;
    panel.style.transform = `translate3d(0, ${at}px, 0)`;
    scrim.style.opacity = String(Math.max(0, Math.min(1, 1 - at / height)));
    // The handle lags behind the sheet's movement by up to 4px, and catches up as it slows.
    const lag = Math.max(-4, Math.min(4, -(y?.velocity || 0) * 0.0025));
    grabber.style.transform = Math.abs(lag) < 0.05 ? '' : `translateY(${lag.toFixed(2)}px)`;
  };
  const fade = (o) => {
    panel.style.opacity = String(o);
    scrim.style.opacity = String(o);
  };

  const y = createSpring(0, {
    response: SPRING.sheet,
    precision: 0.5,
    onUpdate: draw,
    onRest: () => closing && finish(),
  });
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
    const go = () => (quiet ? opacity.to(0) : y.to(height + 24, { velocity }));
    if (delay) setTimeout(go, delay);
    else go();
  }

  // The sheet sits on the keyboard, and is never taller than the screen left above it, so its
  // top stays in sight even when iOS has panned the screen. While the keyboard is up, the gap
  // kept for the home indicator goes, and the field being typed in stays in sight.
  function onViewport() {
    const kb = keyboard();
    panel.style.setProperty('--kb', `${kb.inset}px`);
    if (kb.above) panel.style.setProperty('--above-kb', `${kb.above}px`);
    panel.classList.toggle('typing', kb.inset > 0);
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
  height = panel.offsetHeight || 400;

  window.visualViewport?.addEventListener('resize', onViewport);
  window.visualViewport?.addEventListener('scroll', onViewport);

  if (quiet) {
    fade(0);
    opacity.to(1);
  } else {
    y.set(height);
    draw(height);
    requestAnimationFrame(() => y.to(0));
  }
  return api;
}

export function closeAllSheets() {
  for (const s of [...open]) s.close();
}
