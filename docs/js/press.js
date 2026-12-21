// Presses under a finger, the way a list on iPhone does them (Max, 2026-12-17: every row a finger
// landed on to scroll turned grey). A row, button or tab greys only once the finger has rested on
// it a moment; a finger that moves, or starts the page scrolling, never greys it, and one already
// grey clears. A quick tap still greys it, briefly, as it lifts.
// CSS styles .pressed under a finger and :active with a mouse; html.touch says which is in use.
import { MS } from './motion.js';

const PRESSABLE = 'a[href], button, .select-row';
const SLOP = 10; // px a finger may wander and still be pressing
const root = document.documentElement;

let at = null; // the press under way: { el, x, y, id, wait }
let flash = null; // a tap's grey, still showing: { el, t }

if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) root.classList.add('touch');

function letGo() {
  if (flash) {
    clearTimeout(flash.t);
    flash.el.classList.remove('pressed');
    flash = null;
  }
  if (!at) return;
  clearTimeout(at.wait);
  at.el.classList.remove('pressed');
  at = null;
}

document.addEventListener(
  'pointerdown',
  (e) => {
    root.classList.toggle('touch', e.pointerType === 'touch');
    letGo();
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const el = e.target instanceof Element ? e.target.closest(PRESSABLE) : null;
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    at = { el, x: e.clientX, y: e.clientY, id: e.pointerId };
    at.wait = setTimeout(() => el.classList.add('pressed'), MS.pressWait);
  },
  { capture: true, passive: true },
);

document.addEventListener(
  'pointermove',
  (e) => {
    if (at && e.pointerId === at.id && Math.hypot(e.clientX - at.x, e.clientY - at.y) > SLOP) letGo();
  },
  { capture: true, passive: true },
);

document.addEventListener(
  'pointerup',
  (e) => {
    if (!at || e.pointerId !== at.id) return;
    const { el, wait } = at;
    at = null;
    clearTimeout(wait);
    el.classList.add('pressed');
    flash = { el, t: setTimeout(letGo, MS.pressFlash) };
  },
  { capture: true, passive: true },
);

// The browser took the touch to scroll (pointercancel), or something scrolled under it.
document.addEventListener('pointercancel', letGo, { capture: true, passive: true });
document.addEventListener('scroll', letGo, { capture: true, passive: true });
window.addEventListener('blur', letGo);
