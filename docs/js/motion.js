// Motion built on the one spring. Figures and bars remember their on-screen value by key,
// so a re-render springs on from wherever they are. Motions queued during a render all
// start together on the next frame, the same frame as any sound for that change.
// With Reduce Motion every motion becomes a plain fade.
// Only transform, opacity and stroke-dashoffset are ever animated (MOTION-PASS.md §3).
import { createSpring } from './spring.js';

const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => mq.matches;

/* ---------- Every timing in the app, in one place (MOTION-PASS.md §3) ---------- */

/** Durations, in ms. CSS reads the ones it needs as --t-* custom properties (set below). */
export const MS = {
  press: 100, // a pressed button scales to 0.97 at once
  pressWait: 120, // a finger greys a row only once it has rested this long, so a drag to scroll never does…
  pressFlash: 100, // …and a tap quicker than that still greys it this long
  quiet: 150, // Reduce Motion: shake, pop, morph and dissolve become plain fades this long
  dissolve: 150, // the amount's clear button: digits go, right to left
  icon: 180, // icon swaps: switch icons, the theme check, Filter's count
  swap: 200, // text state swaps: "Save" → "Saved"
  boxCheck: 200, // the ink check in a filter checkbox
  check: 300, // the ink check in a success toast
  shake: 300, // the error shake: three damped swings
  thumb: 220, // a switch's thumb
  theme: 250, // the theme cross-fade
  revert: 1500, // a swapped label goes back
  toast: 4000, // a toast closes by itself
  toastUndo: 6000, // … or after this, when it offers Undo
  alertAfterCoin: 200, // a limit alert follows the coin
  // The bird (flight.js)
  flight: 1100, // longest flight
  perch: 600, // a reached goal: the bird stands on its row
  crouch: 80, // anticipation before takeoff
  squash: 140, // the bird squashes as it lands, and stretches as it leaves the ground
  settle: 100, // follow-through: the feet settle after landing
  coinDrop: 220, // a dropped coin falls on an arc, squashes and fades
  coinPick: 160, // a coin picked up grows into the bird's feet
  coinTurn: 1400, // the carried coin turns once in this long
  appear: 140, // the bird grows in at a button
  vanish: 140, // and fades if it runs out of time
  loop: 380, // a reached goal's loop
  hover: 90, // over the figure, between coin and takeoff
  sheetWait: 800, // longest wait for a sheet to finish closing
  // The loading screen (splash.js)
  splashHold: 600, // it stays at least this long after the app opens…
  splashOut: 400, // …then fades away in this long, the bird and name lifting toward you…
  splashMark: 220, // …and dissolving first, so they never sit as a ghost over the page coming through
  splashGiveUp: 10000, // if the app never starts, index.html takes the loading screen away after this
  // Get started (setup.js)
  page: 440, // the next step slides in from the side it comes from as the last one slides out
  place: 680, // the bird shrinks, flies to its new place and grows back
  reshape: 260, // the speech bubble takes the size of its new words
  type: 22, // the bubble types its words one character at a time… (Max, 2026-12-15: faster; was 45)
  typeComma: 80, // …resting this long after a comma…
  typeStop: 160, // …and this long after a full stop, ? or !
  typeInk: 60, // each character fades in this long
  // The monthly review (review.js, MONTHLY-REVIEW.md §4): one thing at a time.
  reviewIn: 300, // the page fades in, with its title
  reviewCountAt: 300, // the total starts counting up from 0…
  reviewCount: 800, // …and takes this long
  reviewDrawAt: 1100, // the slices draw clockwise, one after another…
  reviewDraw: 700, // …in this long altogether
  reviewRowsAt: 1800, // the list's rows rise 8px and fade in…
  reviewRowGap: 50, // …this far apart…
  reviewRow: 300, // …each taking this long
  reviewOverAt: 2400, // overspent amounts fade into money-out
  reviewOver: 300,
  reviewBirdAt: 2800, // the bird flies in and lands; then the bubble
  reviewQuiet: 300, // Reduce Motion: everything fades in together, this long (MONTHLY-REVIEW.md §4)
  reviewOut: 200, // Done: the page fades away
};

/** Wing poses (and the carried coin's turn) change this many times a second. */
export const POSE_FPS = 12;

/** Spring responses, in seconds (about how long each takes to settle). */
export const SPRING = {
  sheet: 0.34, // sheets: about 350ms
  keyboard: 0.3, // a sheet following the keyboard up or down, about as quickly as it moves
  toast: 0.24,
  menu: 0.24, // the dropdown grows out of its button
  row: 0.26, // rows sliding into place
  count: 0.36, // a figure counting: about 400ms
  bar: 0.36,
  pop: 0.16, // the last digit's 2px drop
  fade: 0.22,
  quiet: 0.14, // Reduce Motion fades: about 150ms
  // The bird
  land: 0.42,
  landReached: 0.34,
  arc: 0.5,
  leave: 1.5,
};

const CSS_MS = ['press', 'icon', 'swap', 'boxCheck', 'check', 'thumb', 'theme', 'quiet'];
for (const k of CSS_MS) document.documentElement.style.setProperty(`--t-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, `${MS[k]}ms`);

/** An ease-out for the few motions that run on a clock rather than a spring. */
export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** An ease-in-out for a cross-fade: the change spreads over the whole time instead of arriving at once. */
export const EASE_FADE = 'cubic-bezier(0.4, 0, 0.2, 1)';

/** A CSS cubic-bezier as a function of progress, for motions drawn frame by frame. */
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (t) => ((ax * t + bx) * t + cx) * t;
  const y = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) {
      const err = x(t) - p;
      if (Math.abs(err) < 1e-6) return y(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0, hi = 1;
    t = p;
    for (let i = 0; i < 30; i++) {
      if (x(t) < p) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return y(t);
  };
}
/** EASE_OUT, as a function. */
export const easeOut = cubicBezier(0.2, 0.8, 0.2, 1);
/** An ease-in, for a coin falling (it speeds up as it drops). */
export const EASE_IN = 'cubic-bezier(0.55, 0, 0.9, 0.5)';
/** An ease-in-out, for the bird changing places in Get started. */
export const EASE_IN_OUT = 'cubic-bezier(0.45, 0, 0.25, 1)';
document.documentElement.style.setProperty('--ease-out', EASE_OUT);

const live = new Map(); // key -> { spring, views: Map<element, draw> }
let queue = [];
let holding = null; // motions collected for a flight's coin, while the change is still being drawn

/** Several elements can show one remembered value (a goal bar on the page and in its sheet). */
function binding(key, initial, precision, response) {
  let rec = live.get(key);
  if (!rec) {
    rec = { views: new Map() };
    rec.spring = createSpring(initial, {
      precision,
      response,
      onUpdate: (x) => {
        for (const [el, draw] of rec.views) if (el.isConnected) draw(x);
      },
      onRest: () => {
        for (const el of rec.views.keys()) if (el.isConnected) rec.onRest?.(el);
      },
    });
    // The latest value asked for. A motion held for a flight's coin is dropped if a newer
    // render asked for something else meanwhile (an Undo tapped mid-flight).
    rec.want = initial;
    live.set(key, rec);
  }
  return rec;
}

function attach(rec, el, draw) {
  rec.views.delete(el);
  rec.views.set(el, draw);
  for (const old of rec.views.keys()) {
    if (rec.views.size <= 4) break;
    rec.views.delete(old);
  }
}

let scheduled = false;

/** Queue work for the next frame. A change that plays a sound flushes the queue itself,
 *  in the same task, so motion and sound start together; anything else starts on its own. */
export function onNextFrame(fn) {
  if (holding) return holding.push(fn);
  queue.push(fn);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    flush();
  });
}

/** Take everything queued without starting it, and anything else queued while this change is
 *  still being drawn (a sheet redrawing after a save): a flight holds the counts until its coin
 *  lands, then calls the returned function (inside a frame) to start them. */
export function hold() {
  const held = queue;
  queue = [];
  holding = held;
  queueMicrotask(() => {
    if (holding === held) holding = null;
  });
  return () => {
    if (holding === held) holding = null;
    for (const fn of held.splice(0)) fn();
  };
}

/** Start everything queued, plus `extra` (a sound), on one frame. */
export function flush(extra) {
  const run = queue;
  queue = [];
  if (!run.length && !extra) return;
  requestAnimationFrame(() => {
    for (const fn of run) fn();
    extra?.();
  });
}

/**
 * A figure counting up from 0 to `value` in `duration` ms on EASE_OUT, with the number pop-in
 * (its last digit rides 2px high, then settles). Returns { finish() } to land it at once.
 */
export function countUp(el, value, format, { duration = MS.reviewCount } = {}) {
  let raf = 0;
  let done = false;
  const land = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    el.textContent = format(value);
  };
  if (reduced() || !value) {
    land();
    return { finish: land };
  }
  let t0 = 0;
  const step = (now) => {
    t0 ||= now;
    const p = Math.min(1, (now - t0) / duration);
    if (p < 1) {
      drawCounting(el, format(Math.round(value * easeOut(p))));
      raf = requestAnimationFrame(step);
      return;
    }
    done = true;
    drawCounting(el, format(value));
    settleDigit(el);
  };
  drawCounting(el, format(0));
  raf = requestAnimationFrame(step);
  return { finish: land };
}

/** Plain opacity fade-in (the Reduce Motion stand-in, and used on its own). */
export function fadeIn(el, { from = 0, response = SPRING.fade } = {}) {
  el.style.opacity = String(from);
  const s = createSpring(from, {
    response,
    onUpdate: (x) => (el.style.opacity = String(x)),
    onRest: () => (el.style.opacity = ''),
  });
  onNextFrame(() => s.to(1));
}

/** A figure while it counts: its last digit rides 2px high, ready to settle (number pop-in).
 *  A symbol after the number ("4,80 €") stays put. */
function drawCounting(el, text) {
  let tail = el.querySelector(':scope > .pop-digit');
  if (!tail || el.childNodes.length !== 3) {
    tail = document.createElement('span');
    tail.className = 'pop-digit';
    tail.style.transform = 'translateY(-2px)';
    el.replaceChildren(document.createTextNode(''), tail, document.createTextNode(''));
  }
  const at = text.search(/\d\D*$/);
  el.firstChild.data = at < 0 ? text : text.slice(0, at);
  tail.textContent = at < 0 ? '' : text[at];
  el.lastChild.data = at < 0 ? '' : text.slice(at + 1);
}

/** When a count lands, its last digit drops the 2px into place. No overshoot. */
function settleDigit(el) {
  const tail = el.querySelector(':scope > .pop-digit');
  if (!tail || !tail.classList.contains('pop-digit')) return;
  const s = createSpring(-2, {
    response: SPRING.pop,
    precision: 0.01,
    onUpdate: (y) => (tail.style.transform = `translateY(${y.toFixed(2)}px)`),
    onRest: () => (tail.style.transform = ''),
  });
  s.to(0);
}

/** A money figure that counts from its last shown value to `value` (cents), then its last digit settles. */
export function countTo(el, key, value, format) {
  const fresh = !live.has(key);
  const rec = binding(key, value, 0.5, SPRING.count);
  const plain = (x) => (el.textContent = format(Math.round(x)));
  rec.onRest = settleDigit;
  attach(rec, el, (x) => drawCounting(el, format(Math.round(x))));
  if (fresh || rec.want === value) return plain(rec.spring.value);
  rec.want = value;
  if (reduced()) {
    rec.spring.set(value);
    plain(value);
    fadeIn(el, { from: 0.25, response: SPRING.quiet });
    return;
  }
  plain(rec.spring.value);
  // Rest once within 0.4% of the jump, so a count lands in about 400ms without a long tail of cents.
  onNextFrame(() => rec.want === value && rec.spring.to(value, { precision: Math.max(0.5, Math.abs(value - rec.spring.value) * 0.004) }));
}

/** A bar fill drawn to scale (0–1), growing from its old width (or height, axis 'y').
 *  Horizontal fills slide in from the left rather than stretch, so their brush texture keeps its shape. */
export function barTo(fill, key, fraction, { axis = 'x' } = {}) {
  const f = Math.max(0, Math.min(1, fraction || 0));
  const fresh = !live.has(key);
  const rec = binding(key, f, 0.001, SPRING.bar);
  const draw =
    axis === 'y'
      ? (x) => (fill.style.transform = `scaleY(${Math.max(0, x)})`)
      : (x) => (fill.style.transform = `translateX(${((Math.min(1, Math.max(0, x)) - 1) * 100).toFixed(3)}%)`);
  attach(rec, fill, draw);
  if (fresh || rec.want === f) return draw(rec.spring.value);
  rec.want = f;
  if (reduced()) {
    rec.spring.set(f);
    draw(f);
    fadeIn(fill, { from: 0.3, response: SPRING.quiet });
    return;
  }
  draw(rec.spring.value);
  onNextFrame(() => rec.want === f && rec.spring.to(f));
}

/** Forget remembered values (after Reset or an import, so nothing counts from old data). */
export function forget() {
  for (const rec of live.values()) rec.spring.stop();
  live.clear();
}

/* ---------- Rows that move: FLIP with the spring ---------- */

/** Positions of every [data-flip] element under root, before a re-render. */
export function capture(root) {
  const out = new Map();
  for (const el of root.querySelectorAll('[data-flip]')) out.set(el.dataset.flip, el.getBoundingClientRect().top);
  return out;
}

/** After a re-render: rows that moved spring back into place; `fresh` rows slide in. */
export function play(root, before, fresh = new Set()) {
  for (const el of root.querySelectorAll('[data-flip]')) {
    const key = el.dataset.flip;
    if (fresh.has(key)) {
      if (reduced()) {
        fadeIn(el);
        continue;
      }
      const h = el.getBoundingClientRect().height || 44;
      el.style.opacity = '0';
      el.style.transform = `translateY(${-h * 0.6}px)`;
      const s = createSpring(0, {
        response: SPRING.row,
        onUpdate: (p) => {
          el.style.opacity = String(p);
          el.style.transform = `translateY(${-h * 0.6 * (1 - p)}px)`;
        },
        onRest: () => {
          el.style.opacity = '';
          el.style.transform = '';
        },
      });
      onNextFrame(() => s.to(1));
      continue;
    }
    if (!before.has(key) || reduced()) continue;
    const dy = before.get(key) - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 0.5) continue;
    el.style.transform = `translateY(${dy}px)`;
    const s = createSpring(dy, {
      precision: 0.2,
      response: SPRING.row,
      onUpdate: (y) => (el.style.transform = `translateY(${y}px)`),
      onRest: () => (el.style.transform = ''),
    });
    onNextFrame(() => s.to(0));
  }
}

/* ---------- Micro-interactions (MOTION-PASS.md §1) ---------- */

/**
 * Icon swap: a small icon (or a count) that changes with a state cross-fades, the new one
 * growing from 0.8 to 1 in 180ms (a plain fade with Reduce Motion). Pages are redrawn after a
 * change, so the last state shown is remembered by key and the swap plays in the new drawing.
 * face(state) draws the face for a state. The element's setState(next) swaps in place.
 */
const iconStates = new Map();
export function iconSwap(key, state, face, className = '') {
  const before = iconStates.has(key) ? iconStates.get(key) : state;
  const el = document.createElement('span');
  el.className = `icon-swap ${className}`.trim();
  el.setAttribute('aria-hidden', 'true');
  const faceFor = (s) => {
    const f = document.createElement('span');
    f.className = 'swap-face';
    const node = face(s);
    if (node) f.append(node);
    return f;
  };
  let current = state;
  let shown = faceFor(state);
  el.append(shown);
  iconStates.set(key, state);
  el.setState = (next) => {
    if (next === current) return;
    current = next;
    iconStates.set(key, next);
    const old = shown;
    shown = faceFor(next);
    el.append(shown);
    crossFade(shown, old);
  };
  if (before !== state) {
    const old = faceFor(before);
    el.prepend(old);
    onNextFrame(() => crossFade(shown, old));
  }
  return el;
}
function crossFade(inEl, outEl) {
  const quiet = reduced();
  const opts = { duration: quiet ? MS.quiet : MS.icon, easing: EASE_OUT };
  const shown = quiet ? { opacity: 1 } : { opacity: 1, transform: 'none' };
  const hidden = quiet ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.8)' };
  inEl.animate([hidden, shown], opts);
  outEl.animate([shown, hidden], { ...opts, fill: 'forwards' }).finished.then(
    () => outEl.remove(),
    () => outEl.remove(),
  );
}

/** Reduce Motion's stand-in for a shake, pop, morph or dissolve: a plain 150ms fade in. */
export function quietFade(el, from = 0.3) {
  return el.animate([{ opacity: from }, { opacity: 1 }], { duration: MS.quiet, easing: 'ease-out' });
}

/** Error shake: three damped swings of 6px over 300ms. Never with a sound. */
export function shake(el) {
  if (!el) return;
  if (reduced()) return quietFade(el);
  const frames = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    frames.push({ transform: `translateX(${(6 * Math.exp(-3 * t) * Math.sin(3 * Math.PI * t)).toFixed(2)}px)` });
  }
  el.getAnimations?.().forEach((a) => a.id === 'shake' && a.cancel());
  const a = el.animate(frames, { duration: MS.shake });
  a.id = 'shake';
  return a;
}

/** Text state swap: the old words fade up 4px as the new ones rise 4px into place (200ms).
 *  With `revertAfter`, the old words come back after that long. */
export function swapText(btn, text, { revertAfter = 0 } = {}) {
  const old = btn.dataset.label ?? btn.textContent;
  btn.dataset.label = old;
  swapIn(btn, btn.textContent, text);
  clearTimeout(btn._revert);
  if (revertAfter) btn._revert = setTimeout(() => swapIn(btn, text, old), revertAfter);
}

/** The text swap itself: `from` rises out as `to` rises in (MS.swap). The element ends as plain text. */
export function swapIn(el, from, to) {
  if (!el.isConnected) return;
  if (reduced()) {
    el.textContent = to;
    quietFade(el, 0);
    return;
  }
  const out = document.createElement('span');
  const inn = document.createElement('span');
  out.textContent = from;
  inn.textContent = to;
  out.setAttribute('aria-hidden', 'true');
  const wrap = document.createElement('span');
  wrap.className = 'swap';
  wrap.append(out, inn);
  el.replaceChildren(wrap);
  const opts = { duration: MS.swap, easing: EASE_OUT, fill: 'both' };
  out.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-4px)' }], opts);
  inn.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], opts).finished.then(
    () => el.firstChild === wrap && (el.textContent = to),
    () => {},
  );
}

/** Text elements holding money (digits, or the hidden ••••) inside `root`, in document order. */
export function moneyTexts(root) {
  const out = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (el && /••••|\d/.test(n.data) && out[out.length - 1] !== el && !el.closest('[aria-hidden=true] .swap')) out.push(el);
  }
  return out;
}

/** After a redraw that only changed how money reads (hide or show amounts), swap each figure's
 *  text from what it said before. Nothing plays if the page's shape changed meanwhile. */
export function swapMoney(root, before) {
  const after = moneyTexts(root);
  if (after.length !== before.length) return;
  after.forEach((el, i) => {
    const to = el.textContent;
    if (before[i] !== to && el.childElementCount === 0) swapIn(el, before[i], to);
  });
}

/** The amount's clear button: the digits fade out from right to left in 150ms, then the field is empty. */
export function dissolve(input) {
  const text = input.value;
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (!text) return;
  const host = input.parentElement;
  const cs = getComputedStyle(input);
  const box = input.getBoundingClientRect();
  const hostBox = host.getBoundingClientRect();
  const ghost = document.createElement('span');
  ghost.className = 'dissolve';
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    left: `${box.left - hostBox.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)}px`,
    top: `${box.top - hostBox.top}px`,
    height: `${box.height}px`,
    font: cs.font,
    letterSpacing: cs.letterSpacing,
    color: cs.color,
  });
  const chars = [...text].map((c) => {
    const span = document.createElement('span');
    span.textContent = c;
    return span;
  });
  ghost.append(...chars);
  host.append(ghost);
  // The placeholder waits until the digits have gone, then fades in (see .dissolving).
  input.classList.add('dissolving');
  const done = () => {
    ghost.remove();
    if (!host.querySelector('.dissolve')) input.classList.remove('dissolving');
  };
  if (reduced()) {
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS.quiet, easing: 'ease-out', fill: 'both' }).finished.then(done, done);
    return;
  }
  const n = chars.length;
  const each = MS.dissolve * 0.6;
  const step = n > 1 ? (MS.dissolve - each) / (n - 1) : 0;
  chars.forEach((span, i) => {
    span.animate(
      [{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(-3px) scale(0.85)' }],
      { duration: each, delay: (n - 1 - i) * step, easing: EASE_OUT, fill: 'both' },
    );
  });
  // The first character (leftmost) goes last.
  chars[0].getAnimations()[0].finished.then(done, done);
}

/** A check drawn in ink (stroke-dashoffset), for success toasts and filter checkboxes. */
export function inkCheck(className = 'ink-check') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5');
  path.setAttribute('pathLength', '1');
  svg.append(path);
  return svg;
}

/* ---------- Get started: the page turn, the typewriter, the bird changing places ---------- */

/** The transform (with transform-origin 0 0) that draws a box laid out at `to` over the rect `r`. */
function over(r, to) {
  const sx = r.width / to.width;
  const sy = r.height / to.height;
  return `translate(${(r.left - to.left).toFixed(2)}px, ${(r.top - to.top).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
}
/** `r` scaled by `k` about the point (x, y). */
const scaled = (r, k, x, y) => ({ left: x + (r.left - x) * k, top: y + (r.top - y) * k, width: r.width * k, height: r.height * k });
const differ = (a, b) => ['left', 'top', 'width', 'height'].some((k) => Math.abs(a[k] - b[k]) > 0.5);
/** Stop what `el` is doing and say where it is now in the layout, and how visible it was. */
function settleFor(el) {
  const opacity = Number(getComputedStyle(el).opacity);
  for (const a of el.getAnimations()) a.cancel();
  return { to: el.getBoundingClientRect(), opacity };
}

/**
 * FLIP: `el` (transform-origin 0 0) has just moved or changed size in the layout. It goes on from
 * `from`, the rect it had on screen before (read with getBoundingClientRect, so a motion already
 * under way carries on from where it is). Reduce Motion: it fades in where it now is.
 */
export function reshape(el, from) {
  const { to, opacity } = settleFor(el);
  if (!differ(from, to) && opacity === 1) return;
  if (reduced()) return void quietFade(el, Math.min(opacity, 0.3));
  el.animate([{ transform: over(from, to), opacity }, { transform: 'none', opacity: 1 }], { duration: MS.reshape, easing: EASE_OUT });
}

/** The bird changing places: it shrinks, flies to its new place and grows back (MS.place). */
export function changePlace(el, from, { shrink = 0.6 } = {}) {
  const { to } = settleFor(el);
  if (!differ(from, to)) return;
  if (reduced()) return void quietFade(el, 0);
  const [fx, fy] = [from.left + from.width / 2, from.top + from.height / 2];
  const [tx, ty] = [to.left + to.width / 2, to.top + to.height / 2];
  const small = (p) => {
    const w = to.width * shrink;
    const hgt = to.height * shrink;
    return { left: fx + (tx - fx) * p - w / 2, top: fy + (ty - fy) * p - hgt / 2, width: w, height: hgt };
  };
  el.animate(
    [
      { offset: 0, transform: over(from, to), easing: EASE_IN_OUT },
      { offset: 0.3, transform: over(small(0.12), to), easing: EASE_IN_OUT },
      { offset: 0.72, transform: over(small(0.88), to), easing: EASE_IN_OUT },
      { offset: 1, transform: 'none' },
    ],
    { duration: MS.place },
  );
}

/**
 * The speech bubble while the bird changes places: it folds into its tail, and opens out of it
 * again at the new place as the bird lands. `tail(rect)` gives the tail's point [x, y].
 */
export function bubbleHop(el, from, tail) {
  const { to, opacity } = settleFor(el);
  if (reduced()) return void quietFade(el, 0);
  const [ox, oy] = tail(from);
  const [nx, ny] = tail(to);
  el.animate(
    [
      { offset: 0, transform: over(from, to), opacity, easing: EASE_IN },
      { offset: 0.25, transform: over(scaled(from, 0.6, ox, oy), to), opacity: 0 },
      { offset: 0.62, transform: over(scaled(to, 0.6, nx, ny), to), opacity: 0, easing: EASE_OUT },
      { offset: 1, transform: 'none', opacity: 1 },
    ],
    { duration: MS.place },
  );
}

/** When the bubble is open again after a hop (for the words to start). */
export const HOP_OPEN = MS.place * 0.8;

/**
 * A typewriter: `layer` shows `text` one character at a time, starting after `delay`, resting a
 * little after commas and full stops. Every character is laid out from the start, unseen, so
 * nothing reflows while it types; drawing new words into the layer stops it. Reduce Motion:
 * the words fade in together.
 */
export function typeOut(layer, text, { delay = 0 } = {}) {
  const chars = [...text];
  const spans = chars.map((c) => {
    const span = document.createElement('span');
    span.textContent = c;
    return span;
  });
  layer.replaceChildren(...spans);
  if (reduced()) return void quietFade(layer, 0);
  let t = delay;
  spans.forEach((span, i) => {
    span.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS.typeInk, delay: t, fill: 'backwards' });
    const c = chars[i];
    const end = i === chars.length - 1 || /\s/.test(chars[i + 1]);
    t += end && /[.?!]/.test(c) ? MS.typeStop : end && /[,;:]/.test(c) ? MS.typeComma : MS.type;
  });
}

/**
 * Get started's page turn. `next` slides in from the side it comes from (dir 1: from the right,
 * going on; -1: from the left, going back) as `ghost`, the last page already lifted out of the
 * layout at the spot and in the state it was in, slides out the other way and is removed.
 * Reduce Motion: the last page goes at once and the next fades in.
 */
export function turnPage(next, ghost, dir, { start } = {}) {
  if (reduced()) {
    ghost?.remove();
    quietFade(next, 0);
    return;
  }
  const off = (d) => `translateX(${d * 36}%)`;
  next.animate([{ opacity: 0, transform: off(dir) }, { opacity: 1, transform: 'none' }], { duration: MS.page, easing: EASE_OUT });
  if (!ghost) return;
  const page = ghost.firstElementChild;
  const gone = () => ghost.remove();
  page
    .animate([{ opacity: start?.opacity ?? 1, transform: start?.transform ?? 'none' }, { opacity: 0, transform: off(-dir) }], { duration: MS.page * 0.8, easing: EASE_OUT, fill: 'forwards' })
    .finished.then(gone, gone);
}

/** A small thing arriving (the progress dot for this step): it grows into place. */
export function growIn(el) {
  if (reduced()) return void quietFade(el, 0);
  el.animate([{ transform: 'scale(0.3)' }, { transform: 'none' }], { duration: MS.reshape, easing: EASE_OUT });
}
