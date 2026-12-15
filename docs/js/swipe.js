// Swipe left on an Activity row to delete it, as in iOS lists (MOTION-PASS.md, Jakob's law).
// The row follows the finger 1:1 and reveals "Delete" behind it. Let go past a third of the
// width (or flick it past a fifth) and it slides away and is deleted, with Undo; otherwise it
// springs back. Vertical scrolling is left to the browser, and a swipe never also opens the row.
import { h } from './dom.js';
import { createSpring } from './spring.js';
import { SPRING } from './motion.js';

const DECIDE = 10; // px before the gesture counts as a swipe or a scroll
const FLICK = -650; // px/s

/** Wrap a row so it can be swiped away. onDelete() returns false if the delete was refused. */
export function swipeToDelete(rowEl, onDelete, flip) {
  const action = h('span.swipe-action', { aria: { hidden: 'true' } }, 'Delete');
  const wrap = h('div.swipe', { data: flip ? { flip } : undefined }, action, rowEl);
  let g = null;
  let x = 0;
  let swallowClick = false;
  const draw = (v) => {
    x = v;
    rowEl.style.transform = v ? `translateX(${v.toFixed(2)}px)` : '';
    action.style.opacity = String(Math.min(1, -v / 72));
  };
  const spring = createSpring(0, { response: SPRING.row, precision: 0.3, onUpdate: draw });

  rowEl.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    spring.stop();
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, from: x, mode: null, samples: [[e.timeStamp, e.clientX]] };
  });
  rowEl.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.mode) {
      if (Math.abs(dy) > DECIDE && Math.abs(dy) > Math.abs(dx)) return (g = null);
      if (Math.abs(dx) < DECIDE || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.mode = 'swipe';
      rowEl.setPointerCapture(e.pointerId);
      wrap.classList.add('swiping');
    }
    let next = g.from + dx;
    if (next > 0) next = next / 6; // a little give to the right, nothing to reveal there
    draw(next);
    g.samples.push([e.timeStamp, e.clientX]);
    while (g.samples.length > 2 && e.timeStamp - g.samples[0][0] > 100) g.samples.shift();
  });
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const swiped = g.mode === 'swipe';
    const [t0, x0] = g.samples[0];
    const [t1, x1] = g.samples[g.samples.length - 1];
    const v = t1 > t0 ? ((x1 - x0) / (t1 - t0)) * 1000 : 0;
    g = null;
    wrap.classList.remove('swiping');
    if (!swiped) return;
    swallowClick = true;
    const width = rowEl.offsetWidth || 320;
    if (x < -width / 3 || (v < FLICK && x < -width / 5)) {
      spring.to(-width - 24, { velocity: v });
      if (onDelete() === false) spring.to(0);
    } else spring.to(0, { velocity: v });
  };
  rowEl.addEventListener('pointerup', end);
  rowEl.addEventListener('pointercancel', end);
  // The click that ends a swipe is not a tap on the row.
  rowEl.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    { capture: true },
  );
  return wrap;
}
