// The monthly review (MONTHLY-REVIEW.md): one full screen recapping a budget month, in the
// app's own ink. Title, the total spent, a donut of the categories, the list that is its
// legend, and the bird landing to say how the limits went. Done or a swipe down closes it.
//
// It plays one thing at a time (§4, timings in MS.review*): the page fades in, the total counts
// up, the slices draw clockwise, the rows rise in, overspent amounts turn money-out, the bird
// lands. A tap anywhere before the end shows the finished page. With Reduce Motion everything
// fades in together and the bird appears without flying.
import { h } from './dom.js';
import { app } from './ctx.js';
import { MS, SPRING, EASE_OUT, reduced, countUp, easeOut } from './motion.js';
import { createSpring } from './spring.js';
import { project, rubber } from './sheet.js';
import { sit, standDown, isSitting, canFly, resit, cancelFlight } from './flight.js';
import { sounds } from './sound.js';
import { formatMoney, amountsHidden } from './logic/money.js';
import { budgetMonthLabel } from './logic/budgetMonth.js';
import { monthReview, reviewMessage, reviewTitle } from './logic/review.js';

const BEHIND = ['.app-header', '#main', '#dock-stack', '.tabs', '.skip'];
const SVG = 'http://www.w3.org/2000/svg';
/** The donut: 200px across, a ring 28px thick, a 1.5px page-coloured gap between slices. */
const SIZE = 200;
const RING = 28;
const R = (SIZE - RING) / 2;
const C = 2 * Math.PI * R;
const GAP = 1.5;
const PEN = 1.5;

let current = null;
let closeCurrent = null;
export const isReviewing = () => current !== null;
/** Close the review at once, with no fade (the lock screen is coming: its figures mustn't show
 *  over it, and the lock makes the app behind inert again straight after). */
export const closeReview = () => closeCurrent?.();

function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** The donut, each slice a dash on one circle, turned to where it starts. */
function donut(review) {
  const el = svg('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, width: SIZE, height: SIZE, class: 'review-donut', 'aria-hidden': 'true' });
  const one = review.slices.length === 1;
  const arcs = review.slices.map((s) => {
    const len = one ? C : Math.max(0, (s.sweep / 360) * C - GAP);
    const arc = svg('circle', {
      cx: SIZE / 2,
      cy: SIZE / 2,
      r: R,
      class: 'review-slice',
      'stroke-width': RING,
      'stroke-dasharray': `${len} ${C}`,
      'stroke-dashoffset': 0,
      transform: `rotate(${(s.start - 90).toFixed(4)} ${SIZE / 2} ${SIZE / 2})`,
    });
    arc.style.stroke = `var(--slice-${s.color + 1})`;
    el.append(arc);
    return { arc, len, from: (s.start / 360) * C };
  });
  // The pen: the ring's two edges in ink, so the chart keeps its edge on every page colour.
  for (const r of [SIZE / 2 - PEN / 2, SIZE / 2 - RING + PEN / 2]) el.append(svg('circle', { cx: SIZE / 2, cy: SIZE / 2, r, class: 'review-edge', 'stroke-width': PEN }));
  return { el, arcs };
}

/** Draw the slices clockwise, one after another, as one sweep on EASE_OUT. Returns { finish() }. */
function drawSlices(arcs) {
  let raf = 0;
  let t0 = 0;
  const show = (reach) => {
    for (const a of arcs) a.arc.setAttribute('stroke-dashoffset', String(a.len - Math.max(0, Math.min(a.len, reach - a.from))));
  };
  const finish = () => {
    cancelAnimationFrame(raf);
    show(C);
  };
  const step = (now) => {
    t0 ||= now;
    const p = Math.min(1, (now - t0) / MS.reviewDraw);
    show(easeOut(p) * C);
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { finish };
}

/** An amount, and for a category that ended over its limit the money-out copy that fades in over it. */
function amountOf(slice) {
  const text = formatMoney(slice.amount, { compact: true });
  if (!slice.over || slice.other) return { el: h('span.review-fig', h('span.review-amount', text)), over: [] };
  const out = h('span.review-out', { aria: { hidden: 'true' } }, text);
  const plus = h('span.review-plus', `+${formatMoney(slice.over, { compact: true })}`);
  const amount = h('span.review-amount.overspent', h('span', text), out);
  return { el: h('span.review-fig', amount, plus), over: [out, plus] };
}

/** Open the review of budget month `bm` over the app. */
export function openReview(bm) {
  if (current) return;
  const review = monthReview(app.state, bm);
  const quiet = reduced();
  const back = document.activeElement;
  const titleId = 'review-title';

  const total = h('p.review-total', formatMoney(0));
  const chart = donut(review);
  const centre = review.biggest
    ? h('div.review-centre', h('span.review-centre-name', review.biggest.name), h('span.review-centre-share', `${review.biggest.percent}%`))
    : null;
  const rows = [];
  const overs = [];
  const list = h(
    'ul.review-list',
    review.slices.map((s) => {
      const fig = amountOf(s);
      overs.push(...fig.over);
      const li = h('li.review-row', h('span.review-dot', { aria: { hidden: 'true' } }), h('span.row-name', s.name), fig.el);
      li.querySelector('.review-dot').style.setProperty('--dot', `var(--slice-${s.color + 1})`);
      rows.push(li);
      return li;
    }),
  );
  const said = reviewMessage(review);
  const bubble = h('div.bubble.review-bubble', h('p.bubble-text', said));
  const perch = h('span.review-perch', { aria: { hidden: 'true' } });
  const talk = h('div.review-talk', bubble, perch);
  const done = h('button.btn.primary', { type: 'button' }, 'Done');
  const adjust = review.outcome === 'over' ? h('button.btn.secondary', { type: 'button' }, 'Adjust limits') : null;
  const page = h(
    'div.review-page',
    h('h1.review-title', { id: titleId }, reviewTitle(bm, app.today)),
    h('p.review-range', `Spent ${budgetMonthLabel(bm)}`),
    total,
    h('div.review-chart', chart.el, centre),
    list,
    talk,
  );
  const foot = h('div.review-foot', adjust, done);
  const screen = h('div.review', { role: 'dialog', aria: { modal: 'true', labelledby: titleId } }, page, foot);
  screen.setAttribute('aria-describedby', 'review-said');
  bubble.firstChild.id = 'review-said';

  /** The total in full, or in whole units when that doesn't fit; scaled down if even that doesn't. */
  let money = (v) => formatMoney(v);
  function fitTotal() {
    const room = page.clientWidth;
    total.textContent = money(review.total);
    if (total.scrollWidth > room) {
      money = (v) => formatMoney(v, { whole: true });
      total.textContent = money(review.total);
    }
    const need = total.scrollWidth;
    total.style.transform = need > room ? `scale(${Math.floor((room / need) * 1e4) / 1e4})` : '';
  }

  /* ---------- the order of things (§4) ---------- */
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let counter = null;
  let sweep = null;
  let finished = false;
  let closing = false;
  let bubbleShown = false;

  const perchAt = () => {
    const r = perch.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  function showBubble() {
    if (bubbleShown || closing) return;
    bubbleShown = true;
    bubble.style.opacity = '';
    if (!quiet) bubble.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: MS.swap, easing: EASE_OUT });
    // A month with nothing over ends on the goal chime; one with something over, quietly.
    if (review.outcome === 'held') sounds.chime();
    finished = true;
  }
  /** The bird to its perch: flying in, unless told not to, Reduce Motion is on, flights are off
   *  in Settings, or the drawing isn't there (on a first launch it loads while the page plays). */
  function land(fly) {
    sit(perchAt, { flyIn: fly && !quiet && app.state.settings.flights !== false && canFly(), onSat: showBubble });
  }
  const fade = (el, keyframes, { delay = 0, duration } = {}) => {
    el.style.opacity = '0';
    const a = el.animate(keyframes, { duration, delay, easing: EASE_OUT, fill: 'backwards' });
    a.onfinish = () => (el.style.opacity = '');
    return a;
  };

  /** Show the finished page at once (a tap before the end). */
  function finishNow() {
    if (finished) return;
    timers.forEach(clearTimeout);
    for (const el of [page, centre, ...rows, ...overs].filter(Boolean)) {
      for (const a of el.getAnimations()) a.cancel();
      el.style.opacity = '';
    }
    if (counter) counter.finish();
    else total.textContent = money(review.total);
    if (sweep) sweep.finish();
    else chart.arcs.forEach((a) => a.arc.setAttribute('stroke-dashoffset', '0'));
    if (!bubbleShown) land(false);
  }

  function play() {
    fitTotal();
    if (quiet) {
      screen.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS.reviewQuiet, easing: EASE_OUT });
      land(false);
      return;
    }
    screen.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS.reviewIn, easing: EASE_OUT });
    chart.arcs.forEach((a) => a.arc.setAttribute('stroke-dashoffset', String(a.len)));
    rows.forEach((r) => (r.style.opacity = '0'));
    overs.forEach((o) => (o.style.opacity = '0'));
    bubble.style.opacity = '0';
    // Hidden amounts stay hidden: the total shows its mask at once and doesn't count.
    if (!amountsHidden()) {
      total.textContent = money(0);
      at(MS.reviewCountAt, () => (counter = countUp(total, review.total, money)));
    }
    // The middle (the biggest category and its share) comes in as the slices draw.
    if (centre) centre.style.opacity = '0';
    at(MS.reviewDrawAt, () => {
      sweep = drawSlices(chart.arcs);
      if (centre) fade(centre, [{ opacity: 0 }, { opacity: 1 }], { duration: MS.reviewDraw });
    });
    at(MS.reviewRowsAt, () =>
      rows.forEach((r, i) => fade(r, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { delay: i * MS.reviewRowGap, duration: MS.reviewRow })),
    );
    at(MS.reviewOverAt, () => overs.forEach((o) => fade(o, [{ opacity: 0 }, { opacity: 1 }], { duration: MS.reviewOver })));
    at(MS.reviewBirdAt, () => land(true));
  }

  /* ---------- closing ---------- */
  function close({ then, velocity = 0, now = false } = {}) {
    if (closing) return;
    closing = true;
    timers.forEach(clearTimeout);
    if (counter) counter.finish();
    if (sweep) sweep.finish();
    removeEventListener('keydown', onKey);
    removeEventListener('resize', onResize);
    // The bird flies off (or, closing at once, is simply put away).
    if (isSitting()) (now ? cancelFlight : standDown)();
    const gone = () => {
      screen.remove();
      for (const sel of BEHIND) document.querySelector(sel)?.removeAttribute('inert');
      delete document.documentElement.dataset.review;
      current = null;
      closeCurrent = null;
      if (then) then();
      else back?.focus?.({ preventScroll: true });
    };
    screen.style.pointerEvents = 'none';
    if (now) {
      y.stop();
      gone();
    } else if (quiet) {
      const a = screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS.quiet, easing: EASE_OUT, fill: 'forwards' });
      a.onfinish = gone;
    } else if (velocity || y.value > 0) {
      afterRest = gone;
      y.to(innerHeight, { velocity });
    } else {
      const a = screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS.reviewOut, easing: EASE_OUT, fill: 'forwards' });
      a.onfinish = gone;
    }
  }
  done.addEventListener('click', () => close());
  adjust?.addEventListener('click', () => close({ then: () => app.go('budgets') }));
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const onResize = () => bubbleShown && resit();

  /* ---------- a tap skips ahead; a drag down closes ---------- */
  let afterRest = null;
  const y = createSpring(0, {
    response: SPRING.sheet,
    precision: 0.5,
    onUpdate: (v) => {
      screen.style.transform = v ? `translate3d(0, ${v}px, 0)` : '';
      if (bubbleShown) resit();
    },
    onRest: () => afterRest?.(),
  });
  let drag = null;
  screen.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || closing || e.target.closest('button')) return;
    y.stop();
    drag = { id: e.pointerId, startY: e.clientY, from: y.value, samples: [[e.timeStamp, e.clientY]], live: false };
    screen.setPointerCapture(e.pointerId);
  });
  screen.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.startY;
    if (!drag.live && Math.abs(dy) < 10) return;
    drag.live = true;
    drag.dy = dy;
    // With Reduce Motion the page stays put; a swipe down still closes it, with a fade.
    if (quiet) return;
    let next = drag.from + dy;
    if (next < 0) next = rubber(next, innerHeight);
    y.set(next);
    drag.samples.push([e.timeStamp, e.clientY]);
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 100) drag.samples.shift();
  });
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const live = drag.live;
    const s = drag.samples;
    const [t0, y0] = s[0];
    const [t1, y1] = s[s.length - 1];
    const v = t1 > t0 ? ((y1 - y0) / (t1 - t0)) * 1000 : 0;
    const dy = drag.dy ?? 0;
    drag = null;
    if (!live) {
      if (e.type === 'pointerup') finishNow();
      return;
    }
    if (quiet) return dy > 80 && close();
    const rest = y.value + project(v);
    if (rest > innerHeight * 0.35 || v > 900) close({ velocity: v });
    else y.to(0, { velocity: v });
  };
  screen.addEventListener('pointerup', up);
  screen.addEventListener('pointercancel', up);

  /* ---------- open ---------- */
  current = screen;
  closeCurrent = () => close({ now: true });
  for (const sel of BEHIND) document.querySelector(sel)?.setAttribute('inert', '');
  document.documentElement.dataset.review = '';
  document.body.append(screen);
  addEventListener('keydown', onKey);
  addEventListener('resize', onResize);
  screen.querySelector('.review-title').tabIndex = -1;
  screen.querySelector('.review-title').focus({ preventScroll: true });
  play();
}
