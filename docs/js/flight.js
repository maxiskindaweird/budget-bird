// The bird carries the coins: whenever money moves, it shows where it went (UPDATE-BUDGET-BIRD.md §6).
// One bird, 56px, drawn in brand/bird-flight.svg and inlined so its watercolour masks load.
// Its position rides two springs (x and y) driven from one frame loop, so a new flight picks
// the bird up wherever it is, at the speed it is going: flights redirect, never queue. The
// wings swap pose 12 times a second while the bird moves every frame. Only transform and
// opacity change, and it never takes a tap. The caller's counts and sound wait for the coin.
// It can also fly in and sit in the logo's pose (brand/bird-160.png), hugging its coin, while it
// asks before you go over budget; then it takes off with the coin, or without it.
// Only the drawing's layer ids are used (#coin, #feet, #tail if there is one, and the data-wing
// poses), so new art can drop in.
// The animation principles (MOTION-PASS.md §2), for the bird only: it crouches before takeoff
// and stretches as it leaves the ground, squashes as it lands, and its feet settle just after
// (follow-through); the coin it carries turns slowly (narrowing to its edge), and a dropped coin
// falls on an arc and squashes. Every timing is in motion.js.
import { createSpring } from './spring.js';
import { MS, SPRING, POSE_FPS, EASE_OUT, EASE_IN } from './motion.js';

const SIZE = 56;
const HALF = SIZE / 2;
const UNIT = SIZE / 120; // one unit of the drawing, in px
const COIN_DY = (101 - 60) * UNIT; // the coin hangs this far below the bird's centre
const POSES = ['up', 'mid', 'down', 'mid'];
const POSE_MS = 1000 / POSE_FPS;
const LAND_PX = 4; // this close, the bird has landed
const PASS_PX = 48; // an arc's top: it turns for the exit without stopping
// Squash and stretch, as fractions of its size: crouching and landing make it wider and
// lower; leaving the ground makes it taller and narrower. Its area stays about the same.
const CROUCH = { x: 1.12, y: 0.84 };
const LANDING = { x: 1.1, y: 0.86 };
const STRETCH = { x: 0.9, y: 1.12 };
const FEET_DEG = 14; // the feet swing back this far on landing, then settle
const COIN_EDGE = 0.14; // the carried coin at its narrowest, turned to its edge
const CARRY = new Set(['in', 'goal-in', 'reached']);
export const SIT = 64; // px: the sitting bird (the logo, which holds its own coin)
// The logo's bird sits left of its picture's centre (the coin is on the right): its body lines up
// with the flying bird's when the picture's centre is this far right and down of the bird's.
const SIT_DX = 9;
const SIT_DY = 2;

let art = null;
let host = null;
let svg = null;
let coin = null;
let coinX = null; // the coin's own groups, made at mount: x and y move it on an arc, turn spins it
let coinY = null;
let coinTurn = null;
let feet = null;
let tail = null;
let quietSit = false; // sitting without having flown (Reduce Motion, Bird flights off)
let raf = 0;
let f = null; // the flight in the air
let pending = null; // the next flight, waiting for a sheet to finish closing
let lastPress = null;
const sx = createSpring(0, { driven: true });
const sy = createSpring(0, { driven: true });
const pos = { x: 0, y: 0, vx: 0, vy: 0 };

/** Load the drawing once, and remember the last button pressed (flights start from it). */
export async function prepareFlight() {
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.('button, label.chip');
      if (b) lastPress = { el: b, at: performance.now() };
    },
    { capture: true },
  );
  try {
    const res = await fetch('brand/bird-flight.svg');
    if (res.ok) art = (await res.text()).replaceAll('../textures/', 'textures/');
  } catch {
    /* no drawing, no flights: every change still counts and sounds at once */
  }
  // Ready before the first flight, so its first frame isn't spent parsing the drawing. Without
  // the drawing the bird can still sit and ask (the logo picture), it just doesn't fly.
  mount();
}

/** Where the press that caused this change was: the button, or the open sheet's main button. */
export function pressPoint() {
  const recent = lastPress && performance.now() - lastPress.at < 1000 && lastPress.el.isConnected ? lastPress.el : null;
  const el = recent || document.querySelector('dialog[open] .sheet-foot .btn.primary');
  const r = el?.getBoundingClientRect();
  if (r?.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { x: innerWidth / 2, y: innerHeight - 140 };
}

export const canFly = () => art !== null;
export const flying = () => f !== null || pending !== null;

function mount() {
  if (!host) {
    host = document.createElement('div');
    host.className = 'flight-bird';
    host.setAttribute('aria-hidden', 'true');
    // A manual popover sits in the top layer, so the bird can fly over an open sheet.
    if (typeof host.showPopover === 'function') host.popover = 'manual';
    else host.hidden = true;
    const pic = document.createElement('img');
    pic.className = 'bird-sit';
    pic.alt = '';
    pic.decoding = 'async';
    pic.src = 'brand/bird-160.png';
    Object.assign(pic.style, {
      width: `${SIT}px`,
      height: `${SIT}px`,
      left: `${HALF - SIT / 2 + SIT_DX}px`,
      top: `${HALF - SIT / 2 + SIT_DY}px`,
    });
    host.append(pic);
    document.body.append(host);
  }
  if (art && !svg) {
    const doc = new DOMParser().parseFromString(art, 'image/svg+xml');
    svg = document.importNode(doc.documentElement, true);
    coin = svg.querySelector('#coin');
    feet = svg.querySelector('#feet');
    tail = svg.querySelector('#tail');
    if (coin) {
      // Wrap the coin's drawing in three groups (whatever the art inside): an arc needs x and y
      // on different easings, and the turn spins it about its own centre.
      const ns = 'http://www.w3.org/2000/svg';
      [coinX, coinY, coinTurn] = ['x', 'y', 'turn'].map((n) => {
        const g = document.createElementNS(ns, 'g');
        g.setAttribute('class', `coin-${n}`);
        g.style.transformBox = 'fill-box';
        g.style.transformOrigin = '50% 50%';
        return g;
      });
      coinTurn.append(...coin.childNodes);
      coinY.append(coinTurn);
      coinX.append(coinY);
      coin.append(coinX);
    }
    for (const el of [feet, tail]) {
      if (!el) continue;
      el.style.transformBox = 'fill-box';
      el.style.transformOrigin = '50% 0';
    }
    host.prepend(svg);
  }
}

function show() {
  if (host.popover) {
    if (host.matches(':popover-open')) host.hidePopover();
    host.showPopover();
  } else host.hidden = false;
}

function hide() {
  if (host.popover) {
    if (host.matches(':popover-open')) host.hidePopover();
  } else host.hidden = true;
}

/** The coin in the bird's feet: held, or gone. Dropped, it falls on an arc (x eases out while
 *  y eases in, like a thrown thing), squashes as it lands and fades; picked up, it grows in. */
function setCoin(held, animate) {
  if (!coin) return;
  for (const el of [coin, coinX, coinY]) for (const a of el.getAnimations()) a.cancel();
  coin.style.opacity = held ? '1' : '0';
  if (!animate) return;
  if (held) {
    coin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS.coinPick, easing: EASE_OUT });
    coinY.animate([{ transform: 'translateY(20px) scale(0.6)' }, { transform: 'none' }], { duration: MS.coinPick, easing: EASE_OUT });
    return;
  }
  const t = { duration: MS.coinDrop, fill: 'forwards' };
  coinX.animate([{ transform: 'none' }, { transform: 'translateX(14px)' }], { ...t, easing: EASE_OUT });
  coinY.animate(
    [
      { transform: 'none', easing: EASE_IN },
      { transform: 'translateY(30px)', offset: 0.75, easing: EASE_OUT },
      { transform: 'translateY(32px) scale(1.25, 0.7)' },
    ],
    t,
  );
  coin.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], t);
}

/**
 * Send the bird. Returns false when there's no drawing to fly, so the caller runs onCoin itself.
 *   kind: 'in' (income), 'out' (spending, a bill paid), 'goal-in', 'goal-out', 'reached'
 *   from: {x, y} where the press was
 *   target(): {x, y} where the coin goes or comes from, or null when it isn't on screen;
 *             read when the flight starts, after any sheet has closed
 *   onCoin(): the counts and the sound, run on the coin's frame
 */
export function fly({ kind, from, target, onCoin }) {
  if (!art) return false;
  mount();
  // The bird is sitting (or landing) to ask about this spend: it takes off with its coin.
  if (f?.kind === 'sit') {
    const crouch = f.sitting;
    takeOff();
    start({ kind, from, target, onCoin: [onCoin], keep: true, crouch }, performance.now());
    if (!raf) raf = requestAnimationFrame(frame);
    return true;
  }
  if (quietSit) standDown();
  const carried = pending ? pending.onCoin : [];
  pending = { kind, from, target, onCoin: [...carried, onCoin], since: performance.now() };
  if (!raf) raf = requestAnimationFrame(frame);
  return true;
}

/* ---------- Sitting to ask (QUICK-SPEND-AND-BIRD-CHECK.md §2) ---------- */

let quietSpot = null;
export const isSitting = () => quietSit || f?.kind === 'sit';

/**
 * Fly in from the left, holding the coin, and sit in the logo's pose. at() gives where the
 * sitting picture's centre goes; it is read every frame on the way in, so the perch can move
 * (a keyboard closing). Without flight (flyIn false, or no drawing) the bird fades in there.
 * onSat() runs once it sits.
 */
export function sit(at, { flyIn = true, onSat } = {}) {
  mount();
  if (f || pending) cancelFlight();
  if (quietSit) finish();
  const spot = () => {
    const p = at();
    return { x: p.x - SIT_DX, y: p.y - SIT_DY };
  };
  if (!flyIn || !art) {
    quietSit = true;
    quietSpot = spot;
    host.dataset.kind = 'sit';
    host.dataset.pose = 'sit';
    placeQuiet();
    show();
    host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS.quiet, easing: 'ease-out' });
    onSat?.();
    return;
  }
  const t = performance.now();
  const p = spot();
  // In from the left edge, above the perch, facing right as the logo does.
  pos.x = -HALF - 4;
  pos.y = Math.max(HALF + 8, p.y - 150);
  pos.vx = 560;
  pos.vy = -140;
  sx.set(pos.x);
  sy.set(pos.y);
  setCoin(true, false);
  f = {
    kind: 'sit',
    legs: [{ type: 'go', x: p.x, y: p.y, response: SPRING.land, land: true, follow: spot }, { type: 'sit' }],
    i: 0,
    t0: t,
    cap: Infinity,
    appear: false,
    carrying: true,
    keep: true,
    sitting: false,
    follow: spot,
    onSat,
    onCoin: [],
    face: 1,
    angle: 0,
    pose: '',
    last: t,
  };
  host.dataset.kind = 'sit';
  delete host.dataset.coin;
  delete host.dataset.pose;
  show();
  if (!raf) raf = requestAnimationFrame(frame);
}

function placeQuiet() {
  const p = quietSpot();
  host.style.opacity = '1';
  host.style.transform = `translate3d(${(p.x - HALF).toFixed(2)}px, ${(p.y - HALF).toFixed(2)}px, 0)`;
}

/** The perch moved (the keyboard closed, the screen turned): sit at the new place. */
export function resit() {
  if (quietSit) return placeQuiet();
  if (!f?.sitting) return;
  const p = f.follow();
  pos.x = p.x;
  pos.y = p.y;
  sx.set(p.x);
  sy.set(p.y);
  draw(performance.now());
}

/** From the perch (or the way in), up and away: fly() then sends it where the coin goes. */
function takeOff() {
  if (f.sitting) {
    pos.vx = -160;
    pos.vy = -440;
  }
  f.sitting = false;
  f.kind = 'out';
  f.onSat = null;
  delete host.dataset.pose;
}

/** Cancel: the bird lets go of the coin and flies off by the nearer edge (or fades where it sits). */
export function standDown() {
  if (quietSit) {
    quietSit = false;
    const a = host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS.quiet, easing: 'ease-out', fill: 'forwards' });
    a.onfinish = () => {
      a.cancel();
      if (!f && !quietSit) finish();
    };
    return;
  }
  if (f?.kind !== 'sit') return;
  const W = innerWidth;
  const out = pos.x > W / 2 ? 1 : -1;
  const legs = [{ type: 'go', x: out > 0 ? W + 900 : -900, y: pos.y - 520, response: SPRING.leave, leave: true, impulse: { x: out * 120, y: -200 } }];
  // From the perch it lets go of the coin, crouches, and leaves by the nearer edge.
  if (f.sitting) legs.unshift({ type: 'crouch', ms: MS.crouch, vx: out * 200, vy: -460 });
  takeOff();
  setCoin(false, true);
  const t = performance.now();
  Object.assign(f, {
    kind: 'leave',
    legs,
    i: 0,
    t0: t,
    cap: MS.flight,
    carrying: false,
    keep: false,
  });
  host.dataset.kind = 'leave';
  if (!raf) raf = requestAnimationFrame(frame);
}

/** Land at once: run anything still waiting for a coin, and put the bird away. */
export function cancelFlight() {
  const left = [...(f?.onCoin || []), ...(pending?.onCoin || [])];
  pending = null;
  finish();
  for (const fn of left) fn();
}

function start(req, t) {
  const W = innerWidth;
  const H = innerHeight;
  const redirect = f !== null;
  const onCoin = [...(redirect ? f.onCoin : []), ...req.onCoin];
  const carry = req.keep || CARRY.has(req.kind);
  const p = req.from;
  const nearRight = p.x > W / 2;

  if (!redirect) {
    if (req.kind === 'in') {
      // Income flies in from the nearer edge, at the height of the press.
      pos.x = nearRight ? W + HALF + 4 : -HALF - 4;
      pos.y = Math.min(H - 100, Math.max(100, p.y));
      pos.vx = nearRight ? -520 : 520;
      pos.vy = -260;
    } else {
      // Everything else takes off from the button: up, and out to the side, so the path curves.
      // It crouches there first (anticipation), so it leaves with that speed after the crouch.
      pos.x = p.x;
      pos.y = p.y - 8;
      pos.vx = req.kind === 'reached' ? 0 : nearRight ? 220 : -220;
      pos.vy = req.kind === 'reached' ? 0 : -420;
      req.crouch = true;
    }
    sx.set(pos.x);
    sy.set(pos.y);
    setCoin(carry, false);
  } else if (carry !== f.carrying) setCoin(carry, true);

  const goal = req.target?.() || null;
  const land = goal && {
    x: Math.min(W - HALF, Math.max(HALF, goal.x)),
    y: Math.max(HALF + 8, goal.y - COIN_DY),
  };
  const fromX = redirect ? pos.x : p.x;
  const out = fromX > W / 2 ? -1 : 1; // leave by the far edge
  const legs = [];
  if (req.crouch) legs.push({ type: 'crouch', ms: MS.crouch, vx: pos.vx, vy: pos.vy });
  if (req.kind === 'reached' && !redirect) {
    legs.push({ type: 'loop', dir: (land ? land.x >= pos.x : !nearRight) ? 1 : -1, ms: MS.loop, r: 34, drift: 72 });
  }
  if (land) {
    legs.push({ type: 'go', x: land.x, y: land.y, response: req.kind === 'reached' ? SPRING.landReached : SPRING.land, land: true });
    legs.push({ type: 'coin' });
    legs.push({ type: 'wait', ms: req.kind === 'reached' ? MS.perch : MS.hover, perch: req.kind === 'reached' });
    legs.push({ type: 'go', x: out > 0 ? W + 900 : -900, y: land.y - 480, response: SPRING.leave, leave: true, impulse: { x: out * 120, y: -300 } });
  } else {
    // The target isn't on screen: a gentle arc across instead, the coin moment at its top.
    const top = { x: W / 2, y: Math.min(H * 0.55, Math.max(H * 0.22, pos.y - 240)) };
    legs.push({ type: 'go', x: top.x, y: top.y, response: SPRING.arc, pass: PASS_PX });
    legs.push({ type: 'coin' });
    legs.push({ type: 'go', x: out > 0 ? W + 900 : -900, y: top.y + 260, response: SPRING.leave, leave: true });
  }

  f = {
    kind: req.kind,
    legs,
    i: 0,
    t0: t,
    cap: MS.flight + (req.kind === 'reached' ? MS.perch : 0),
    appear: !redirect && req.kind !== 'in',
    carrying: carry,
    keep: Boolean(req.keep),
    onCoin,
    face: redirect ? f.face : (land ? land.x >= pos.x : !nearRight) ? 1 : -1,
    angle: redirect ? f.angle : 0,
    pose: '',
    last: t,
    squash: redirect ? f.squash : null,
  };
  host.dataset.kind = req.kind;
  delete host.dataset.coin;
  show();
}

/** Squash or stretch: { x, y } at its fullest halfway through, eased in and out over MS.squash. */
function pulse(shape, t) {
  f.squash = { shape, t0: t };
}
function squashNow(t) {
  const q = f.squash;
  if (!q) return { x: 1, y: 1 };
  const u = (t - q.t0) / MS.squash;
  if (u >= 1) {
    f.squash = null;
    return { x: 1, y: 1 };
  }
  const k = Math.sin(Math.PI * Math.max(0, u));
  return { x: 1 + (q.shape.x - 1) * k, y: 1 + (q.shape.y - 1) * k };
}

/** Follow-through: on landing the feet (and a tail, if the art has one) are swung back, and
 *  come to rest over MS.settle. */
function settleFeet(t) {
  f.feet = t;
}
function drawFeet(t) {
  if (!f.feet) return;
  const u = Math.min(1, (t - f.feet) / MS.settle);
  const deg = FEET_DEG * (1 - u) * (1 - u);
  for (const el of [feet, tail]) if (el) el.style.transform = deg > 0.05 ? `rotate(${deg.toFixed(2)}deg)` : '';
  if (u >= 1) f.feet = null;
}

function coinMoment() {
  // A coin it was asked about stays in its feet: that's the spend, flying away.
  if (!f.keep) {
    setCoin(!f.carrying, true);
    f.carrying = !f.carrying;
  }
  host.dataset.coin = String(Math.round(performance.now()));
  for (const fn of f.onCoin.splice(0)) fn();
}

function begin(leg, t) {
  leg.t0 = t;
  if (leg.type === 'crouch') {
    pos.vx = pos.vy = 0;
    pulse(CROUCH, t - MS.squash / 2 + leg.ms); // at its lowest just as the crouch ends
  } else if (leg.type === 'go') {
    const vx = pos.vx + (leg.impulse?.x || 0);
    const vy = pos.vy + (leg.impulse?.y || 0);
    sx.to(leg.x, { response: leg.response, velocity: vx });
    sy.to(leg.y, { response: leg.response, velocity: vy });
  } else if (leg.type === 'loop') {
    leg.cx = pos.x;
    leg.cy = pos.y - leg.r;
  } else if (leg.type === 'coin') coinMoment();
  else if (leg.type === 'sit') {
    // Down on the perch: the logo's pose takes over (a cross-fade), and it waits to be told.
    const p = f.follow();
    pos.x = p.x;
    pos.y = p.y;
    pos.vx = pos.vy = 0;
    sx.set(p.x);
    sy.set(p.y);
    f.sitting = true;
    f.angle = 0;
    host.dataset.pose = 'sit';
    const sat = f.onSat;
    f.onSat = null;
    sat?.();
  }
}

const offscreen = () => pos.x < -SIZE || pos.x > innerWidth + SIZE || pos.y < -SIZE || pos.y > innerHeight + SIZE;

function advance(t) {
  for (let guard = 0; guard < 8; guard++) {
    const leg = f.legs[f.i];
    if (!leg) return finish();
    if (leg.t0 === undefined) begin(leg, t);
    if (leg.type === 'coin') {
      f.i++;
      continue;
    }
    if (leg.type === 'sit') return;
    if (leg.type === 'crouch') {
      if (t - leg.t0 < leg.ms) return;
      // Up and away, stretching as it leaves the ground.
      pos.vx = leg.vx;
      pos.vy = leg.vy;
      sx.set(pos.x);
      sy.set(pos.y);
      pulse(STRETCH, t);
      f.i++;
      continue;
    }
    if (leg.follow) {
      const p = leg.follow();
      if (Math.abs(p.x - leg.x) > 0.5 || Math.abs(p.y - leg.y) > 0.5) {
        leg.x = p.x;
        leg.y = p.y;
        sx.to(p.x, { response: leg.response });
        sy.to(p.y, { response: leg.response });
      }
    }
    if (leg.type === 'loop') {
      const s = leg.ms / 1000;
      const u = Math.min(1, (t - leg.t0) / leg.ms);
      const th = Math.PI * (1 - Math.cos(Math.PI * u)); // 0 → 2π, easing in and out
      const dth = (Math.PI * Math.PI * Math.sin(Math.PI * u)) / s;
      pos.x = leg.cx + leg.dir * (leg.drift * u + leg.r * Math.sin(th));
      pos.y = leg.cy + leg.r * Math.cos(th);
      pos.vx = leg.dir * (leg.drift / s + leg.r * Math.cos(th) * dth);
      pos.vy = -leg.r * Math.sin(th) * dth;
      if (u < 1) return;
      sx.set(pos.x);
      sy.set(pos.y);
      f.i++;
      continue;
    }
    sx.step(t);
    sy.step(t);
    pos.x = sx.value;
    pos.y = sy.value;
    pos.vx = sx.velocity;
    pos.vy = sy.velocity;
    if (leg.type === 'wait') {
      if (t - leg.t0 < leg.ms) return;
      f.i++;
      continue;
    }
    const d = Math.hypot(leg.x - pos.x, leg.y - pos.y);
    if (leg.leave) return offscreen() ? finish() : undefined;
    if ((leg.land && d < LAND_PX) || (leg.pass && d < leg.pass)) {
      if (leg.land) {
        pulse(LANDING, t);
        settleFeet(t);
      }
      f.i++;
      continue;
    }
    return;
  }
}

function draw(t) {
  const leg = f.legs[f.i];
  const dt = Math.min(64, t - f.last);
  f.last = t;
  const looping = leg?.type === 'loop';
  const perched = (leg?.type === 'wait' && leg.perch) || f.sitting;
  if (f.sitting) f.face = 1; // the logo is never mirrored
  else if (looping) f.face = leg.dir;
  else if (pos.vx > 60) f.face = 1;
  else if (pos.vx < -60) f.face = -1;

  // Nose along the path: fully round a loop, otherwise a gentle pitch that banks into turns.
  if (looping) {
    let a = f.face > 0 ? Math.atan2(pos.vy, pos.vx) : Math.atan2(-pos.vy, -pos.vx);
    while (a - f.angle > Math.PI) a -= 2 * Math.PI;
    while (a - f.angle < -Math.PI) a += 2 * Math.PI;
    f.angle = a;
  } else {
    f.angle = Math.atan2(Math.sin(f.angle), Math.cos(f.angle));
    const aim = perched ? 0 : Math.max(-0.45, Math.min(0.45, Math.atan2(pos.vy, Math.abs(pos.vx)) * 0.5)) * f.face;
    f.angle += (aim - f.angle) * (1 - Math.exp(-dt / 70));
  }

  const age = t - f.t0;
  const grow = f.appear ? Math.min(1, age / MS.appear) : 1;
  const fadeOut = Math.max(0, Math.min(1, (f.cap - age) / MS.vanish));
  const scale = 0.6 + 0.4 * (1 - (1 - grow) * (1 - grow));
  const q = squashNow(t);
  host.style.opacity = String(Math.min(grow, fadeOut));
  host.style.transform = `translate3d(${(pos.x - HALF).toFixed(2)}px, ${(pos.y - HALF).toFixed(2)}px, 0) rotate(${f.angle.toFixed(4)}rad) scale(${(f.face * scale * q.x).toFixed(3)}, ${(scale * q.y).toFixed(3)})`;

  const crouching = leg?.type === 'crouch';
  const pose = perched || crouching ? 'down' : POSES[Math.floor(age / POSE_MS) % POSES.length];
  if (pose !== f.pose) svg.dataset.wing = f.pose = pose;
  drawFeet(t);
  // The carried coin turns slowly, narrowing to its edge and back (a flip drawn with scaleX).
  if (coinTurn) {
    const turn = f.carrying ? Math.max(COIN_EDGE, Math.abs(Math.cos((Math.PI * age) / MS.coinTurn))) : 1;
    coinTurn.style.transform = turn > 0.999 ? '' : `scaleX(${turn.toFixed(3)})`;
  }
}

function frame(t) {
  raf = requestAnimationFrame(frame);
  if (pending) {
    const closing = document.querySelector('dialog.sheet-host.closing');
    if (!closing || t - pending.since > MS.sheetWait) {
      const req = pending;
      pending = null;
      start(req, t);
    }
  }
  if (!f) {
    if (!pending) stopLoop();
    return;
  }
  advance(t);
  if (!f) return;
  if (t - f.t0 >= f.cap) return finish();
  draw(t);
  // Sitting still (once the landing squash and the feet have settled): nothing moves until it
  // is told to go, so no frames are spent.
  if (f.sitting && !pending && !f.squash && !f.feet) stopLoop();
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function finish() {
  const left = f ? f.onCoin.splice(0) : [];
  f = null;
  quietSit = false;
  if (host) {
    hide();
    host.style.transform = '';
    host.style.opacity = '';
    delete host.dataset.kind;
    delete host.dataset.pose;
  }
  for (const el of [feet, tail, coinTurn]) if (el) el.style.transform = '';
  if (!pending) stopLoop();
  for (const fn of left) fn();
}
