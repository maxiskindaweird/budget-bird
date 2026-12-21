// Boot, the one save, routing between pages, and the effects of each change
// (count, slide, sound, alerts). Every figure is worked out from the records on render.
import { loadState, saveState, KEY } from './logic/store.js';
import { defaultState, currencyOf } from './logic/state.js';
import { todayISO } from './logic/dates.js';
import { budgetMonthFor } from './logic/budgetMonth.js';
import { alertsToFire, markAlertsShown } from './logic/alerts.js';
import { goalReached } from './logic/goals.js';
import { categoryName } from './logic/categories.js';
import { planImport } from './logic/backup.js';
import { divFloor, setAmountsHidden, amountsHidden, setCurrency } from './logic/money.js';
import { setUi } from './logic/actions.js';
import { app } from './ctx.js';
import { h, icon } from './dom.js';
import { createSpring } from './spring.js';
import { reduced, flush, hold, capture, play, forget, moneyTexts, swapMoney } from './motion.js';
import { prepareFlight, canFly, fly, cancelFlight, pressPoint } from './flight.js';
import { armAudio, setSoundEnabled, sounds } from './sound.js';
import { showToast } from './toast.js';
import { watchUpdates } from './update.js';
import { liftSplash, afterSplash, splashUp } from './splash.js';
import { closeAllSheets } from './sheet.js';
import './press.js';
import { isIOS, isInstalled } from './platform.js';
import * as home from './pages/home.js';
import * as activity from './pages/activity.js';
import * as budgets from './pages/budgets.js';
import * as goals from './pages/goals.js';
import * as insights from './pages/insights.js';
import * as settings from './pages/settings.js';
import * as owed from './pages/owed.js';
import { showLock, isLocked, LOCK_AFTER_MS } from './lock.js';
import { updateBadge } from './badge.js';
import { showSetup, isSettingUp } from './setup.js';
import { openReview, isReviewing, closeReview } from './review.js';
import { reviewDue, markReviewed } from './logic/review.js';

const PAGES = { home, activity, budgets, goals, insights, settings, owed };
const ORDER = ['home', 'activity', 'budgets', 'goals', 'insights', 'settings', 'owed'];
/** Pages reached from another page (Settings from Home, Money owed from Home or Settings):
 *  no tab of their own, and Done goes back to the tab they came from. */
const SIDE = new Set(['settings', 'owed']);
const TITLES = { home: 'Budget Bird', activity: 'Activity', budgets: 'Budgets', goals: 'Goals', insights: 'Insights', settings: 'Settings', owed: 'Money owed' };
const PAGE_COLOUR = { 'budget-bird': '#DFEBF3', 'apple-dark': '#161617', 'harbour-night': '#0E1B1F' };

const root = document.documentElement;
const sections = Object.fromEntries([...document.querySelectorAll('.page')].map((s) => [s.dataset.page, s]));
const scrollMemory = {};
let lastTab = 'home';

/* ---------- State and change ---------- */

function refreshToday() {
  const today = todayISO();
  const changed = today !== app.today;
  app.today = today;
  app.bm = budgetMonthFor(today, app.state.settings.monthStartDay);
  return changed;
}

function persistSave(state) {
  if (saveState(localStorage, state)) return true;
  showToast('This device is out of space, so that change wasn’t saved.', { kind: 'error' });
  return false;
}

/**
 * Replace the state, save it, re-render, and play what the change means:
 * fresh rows slide in, figures count, a tick for money in or out, the chime for a goal
 * reached and an alert for a limit, all starting on one frame.
 * `fly` ('in', 'out', 'goal-in', 'goal-out', with `goalId` for goals) sends the bird first:
 * then the counts, the sound and any alert wait for the frame its coin lands or is picked up.
 * `quietAlerts` (a category id): the bird already asked about going over there, so that
 * category's alert is marked as shown without sliding in (it still shows on Budgets and Home).
 */
function commit(next, { fresh = [], sound = null, rerender = true, fly: kind = null, goalId = null, quietAlerts = null } = {}) {
  const prev = app.state;
  if (!persistSave(next)) return false;
  app.state = next;
  setSoundEnabled(next.settings.sound);
  updateBadge(next, app.today);
  if (next.settings.flights === false) cancelFlight();
  if (next.settings.theme !== prev.settings.theme) applyTheme(next.settings.theme, true);
  setCurrency(currencyOf(next));
  refreshToday();
  const from = kind ? pressPoint() : null;
  if (rerender) renderCurrent(new Set(fresh));
  renderBanner();

  const reached = next.goals.find((g) => {
    const before = prev.goals.find((p) => p.id === g.id);
    return goalReached(next, g) && !(before && goalReached(prev, before));
  });
  const tick = sound === 'in' ? sounds.tickIn : sound === 'out' ? sounds.tickOut : null;
  const playSound = tick || reached ? () => { tick?.(); if (reached) sounds.chime(); } : undefined;

  if (kind && next.settings.flights !== false && !reduced() && canFly()) {
    const goal = kind === 'goal-in' && reached?.id === goalId ? 'reached' : kind;
    const release = hold();
    fly({
      kind: goal,
      from,
      target: kind === 'in' || kind === 'out' ? heroPoint : goalPoint(goalId),
      onCoin: () => {
        release();
        playSound?.();
        fireAlerts(200, quietAlerts);
      },
    });
    return true;
  }
  flush(playSound);
  fireAlerts(tick ? 200 : 0, quietAlerts);
  return true;
}

/* ---------- Where the bird flies to ---------- */

/** The element's box, if it is on screen and not under an open sheet. */
function onScreen(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || r.bottom < 56 || r.top > innerHeight - 140) return null;
  const sheet = [...document.querySelectorAll('dialog.sheet-host[open]:not(.closing)')].pop();
  return sheet && !sheet.contains(el) ? null : r;
}

/** Available to spend on Home: the coin drops into (or is picked up from) the top of its figure,
 *  so the bird hovers above the number rather than over it while it counts. */
function heroPoint() {
  const r = app.route === 'home' ? onScreen(sections.home.querySelector('.hero-figure')) : null;
  return r && { x: r.left + r.width * 0.8, y: r.top + r.height * 0.22 };
}

/** A goal's bar, in its open sheet or on the page, at the end of its new fill. */
function goalPoint(id) {
  return () => {
    const bars = [...document.querySelectorAll('[data-bar]')].filter((b) => b.dataset.bar === `goal:${id}`).reverse();
    for (const bar of bars) {
      const r = onScreen(bar);
      if (r) return { x: r.left + r.width * Math.min(0.92, Math.max(0.08, Number(bar.dataset.to) || 0)), y: r.top + r.height / 2 };
    }
    return null;
  };
}

const ALERT_ORDER = { 80: 0, 100: 1, over: 2 };
function alertText(a) {
  const name = categoryName(a.categoryId, app.state);
  if (a.level === 'over') return `${name} is over its limit.`;
  if (a.level === '100') return `${name} has reached its limit.`;
  return `${name} is at ${divFloor(a.spent * 100, a.limit)}% of its limit.`;
}

/** Each alert level fires once per budget month; the keys live in ui.alertsShown. */
function fireAlerts(delay = 0, quietFor = null) {
  const fire = alertsToFire(app.state, app.bm);
  if (!fire.length) return;
  const next = markAlertsShown(app.state, fire);
  if (!persistSave(next)) return;
  app.state = next;
  const loud = fire.filter((a) => a.categoryId !== quietFor);
  if (!loud.length) return;
  const top = loud.reduce((a, b) => (ALERT_ORDER[b.level] > ALERT_ORDER[a.level] ? b : a));
  const tone = loud.some((a) => a.level === '100' || a.level === 'over') ? sounds.limit : undefined;
  const show = () => showToast(alertText(top), { kind: 'alert', withSound: tone });
  if (delay) setTimeout(show, delay);
  else show();
}

/**
 * The month that just ended, the first time the app opens after it, once (MONTHLY-REVIEW.md §1).
 * Never over Get started, the lock screen or an open sheet: it waits for the next opening.
 */
function showDueReview() {
  if (isReviewing() || isSettingUp() || isLocked() || root.classList.contains('sheet-open')) return;
  const bm = reviewDue(app.state, app.today);
  if (!bm) return;
  const next = markReviewed(app.state, bm);
  if (!persistSave(next)) return;
  app.state = next;
  openReview(bm);
}

/* ---------- Rendering and routing ---------- */

/** The dock: controls fixed just above the tab bar (Insights views, Activity's Filter),
 *  within reach of the thumb. Each render of a page sets it, or leaves it empty. */
const dock = document.getElementById('dock');
let dockClaimed = false;
function setDock(...nodes) {
  dockClaimed = true;
  const kids = nodes.flat().filter(Boolean);
  // The same controls as now (Activity keeps its search field): leave them, so typing keeps its place.
  if (kids.length === dock.children.length && kids.every((k, i) => dock.children[i] === k)) return;
  const active = dock.contains(document.activeElement) ? [...dock.querySelectorAll('button')].indexOf(document.activeElement) : -1;
  dock.replaceChildren(...kids);
  if (active >= 0) dock.querySelectorAll('button')[active]?.focus();
}

/** Pages pad their bottom by whatever sits above the tab bar (dock and banner). */
function watchStack() {
  const stack = document.getElementById('dock-stack');
  const set = () => {
    root.style.setProperty('--stack-h', `${stack.offsetHeight}px`);
    updateBounce(); // the padding it sets can make the page taller than the screen, or not
  };
  new ResizeObserver(set).observe(stack);
  set();
}

function renderCurrent(fresh = new Set()) {
  const sec = sections[app.route];
  const before = capture(sec);
  dockClaimed = false;
  PAGES[app.route].render(sec, { fresh });
  if (!dockClaimed) setDock();
  play(sec, before, fresh);
}

/** Hide amounts (FEATURES-2.md §3): every figure becomes $•••• or shows again, each with
 *  the text swap, in place. The choice is saved (Max, 2026-12-22): a refresh or a restart
 *  opens the app the way it was left. */
function toggleAmounts(hide = !amountsHidden()) {
  if (hide === amountsHidden()) return;
  const sec = sections[app.route];
  const before = moneyTexts(sec).map((el) => el.textContent);
  setAmountsHidden(hide);
  const next = setUi(app.state, { amountsHidden: hide });
  if (persistSave(next)) app.state = next;
  renderCurrent();
  swapMoney(sec, before);
}

const fx = {};
function sectionFx(name) {
  if (fx[name]) return fx[name];
  const sec = sections[name];
  const f = { leaving: false };
  const draw = () => {
    sec.style.opacity = f.o.value >= 1 ? '' : String(Math.max(0, f.o.value));
    sec.style.transform = Math.abs(f.x.value) < 0.05 ? '' : `translate3d(${f.x.value}px, 0, 0)`;
  };
  f.o = createSpring(1, {
    response: 0.3,
    onUpdate: draw,
    onRest: (v) => f.leaving && v <= 0 && finishLeave(name),
  });
  f.x = createSpring(0, { response: 0.34, precision: 0.05, onUpdate: draw });
  return (fx[name] = f);
}

function finishLeave(name) {
  const sec = sections[name];
  const f = fx[name];
  f.leaving = false;
  sec.hidden = true;
  sec.classList.remove('leaving');
  sec.style.top = sec.style.left = sec.style.width = '';
  f.x.set(0);
  f.o.set(0);
}

function updateChrome(route) {
  root.dataset.route = route;
  document.getElementById('page-title').textContent = TITLES[route];
  document.title = route === 'home' ? 'Budget Bird' : `${TITLES[route]} · Budget Bird`;
  // Settings opens from a gear at the top right of every page (Max, 2026-12-16 on Home; 2026-12-22
  // on every page). Settings itself has none: it closes with Done.
  document.getElementById('settings-btn').hidden = route === 'settings';
  // Settings and Money owed sit inside the tab they were opened from (Home): it stays marked.
  const tabOf = SIDE.has(route) ? lastTab : route;
  for (const tab of document.querySelectorAll('.tab')) {
    if (tab.dataset.page === tabOf) tab.setAttribute('aria-current', route === tabOf ? 'page' : 'true');
    else tab.removeAttribute('aria-current');
  }
}

/** Switch pages: the old page fades out where it is while the new one fades in with a slight slide. */
function show(route, { animate = true } = {}) {
  const prev = app.route;
  if (route === prev && !sections[route].hidden) return;
  if (!SIDE.has(route)) lastTab = route;
  scrollMemory[prev] = window.scrollY;
  const out = sections[prev];
  const inn = sections[route];
  const fo = sectionFx(prev);
  const fi = sectionFx(route);

  if (animate && prev !== route) {
    const r = out.getBoundingClientRect();
    out.classList.add('leaving');
    out.style.top = `${r.top}px`;
    out.style.left = `${r.left}px`;
    out.style.width = `${r.width}px`;
    fo.leaving = true;
  } else if (prev !== route) {
    finishLeave(prev);
  }

  fi.leaving = false;
  inn.classList.remove('leaving');
  inn.style.top = inn.style.left = inn.style.width = '';
  const wasHidden = inn.hidden;
  inn.hidden = false;
  app.route = route;
  updateChrome(route);
  renderCurrent();
  window.scrollTo(0, scrollMemory[route] || 0);
  onScroll();

  if (!animate || prev === route) {
    fi.o.set(1);
    fi.x.set(0);
    return;
  }
  const dir = ORDER.indexOf(route) >= ORDER.indexOf(prev) ? 1 : -1;
  if (wasHidden) {
    fi.o.set(0);
    fi.x.set(reduced() ? 0 : dir * 14);
  }
  requestAnimationFrame(() => {
    fo.o.to(0);
    if (!reduced()) fo.x.to(-dir * 8);
    fi.o.to(1);
    fi.x.to(0);
  });
}

function routeFromHash() {
  const r = location.hash.replace(/^#/, '');
  return ORDER.includes(r) ? r : 'home';
}

function go(route, { push = SIDE.has(route) } = {}) {
  if (!ORDER.includes(route)) route = 'home';
  closeAllSheets();
  if (location.hash !== `#${route}`) {
    if (push) history.pushState(null, '', `#${route}`);
    else history.replaceState(null, '', `#${route}`);
  }
  show(route);
}

function onScroll() {
  document.querySelector('.app-header').classList.toggle('scrolled', window.scrollY > 2);
}

/** A page taller than the screen may bounce at its ends; one that fits never moves (app.css). */
function updateBounce() {
  root.classList.toggle('scrolls', root.scrollHeight > root.clientHeight + 1);
}

/* ---------- Theme ---------- */

function updateThemeColour() {
  document.querySelector('meta[name="theme-color"]').setAttribute('content', PAGE_COLOUR[root.dataset.theme] || PAGE_COLOUR['budget-bird']);
}

/** Cross-fade the whole screen (MS.theme) and update theme-color. */
function applyTheme(theme, animate) {
  if (root.dataset.theme === theme) return updateThemeColour();
  const swap = () => {
    root.dataset.theme = theme;
    updateThemeColour();
  };
  if (!animate) return swap();
  // A cross-fade where the browser has view transitions; elsewhere the colours change at once
  // (colours are never animated, MOTION-PASS.md §3).
  if (document.startViewTransition) document.startViewTransition(swap);
  else swap();
}

/* ---------- Keeping data safe on iPhone ---------- */


function renderBanner() {
  const slot = document.getElementById('banner-slot');
  const want = isIOS() && !isInstalled() && !app.state.ui.bannerDone;
  if (!want) return slot.replaceChildren();
  if (slot.firstChild) return;
  const close = h('button.icon-btn', { type: 'button', aria: { label: 'Close' } }, icon('close'));
  close.addEventListener('click', () => commit(setUi(app.state, { bannerDone: true }), { rerender: false }));
  slot.replaceChildren(h('div.banner.card', h('p', 'Add Budget Bird to your Home Screen so Safari keeps your data.'), close));
}

/* ---------- Damaged save ---------- */

function showDamaged(loaded) {
  root.dataset.route = 'damaged';
  document.getElementById('page-title').textContent = 'Budget Bird';
  document.getElementById('settings-btn').hidden = true; // nothing to set until the save is sorted
  for (const s of Object.values(sections)) s.hidden = true;
  const error = h('p.form-error', { role: 'alert' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    const plan = planImport(defaultState(), await f.text());
    file.value = '';
    if (!plan.ok) return (error.textContent = plan.reason);
    if (!saveState(localStorage, plan.state)) return (error.textContent = 'This device is out of space.');
    screen.remove();
    setDock();
    start(plan.state);
  });
  const fresh = () => {
    const s = defaultState();
    if (!saveState(localStorage, s)) return (error.textContent = 'This device is out of space.');
    screen.remove();
    setDock();
    start(s);
  };
  const screen = h(
    'section.damaged',
    h('h2.section-title', 'Your save couldn’t be read'),
    h('p', `Nothing was changed. A copy is kept on this device${loaded.copiedTo ? ` as ${loaded.copiedTo}` : ''}.`),
    error,
    file,
  );
  document.getElementById('main').append(screen);
  // The two choices sit at the bottom, within reach.
  setDock(
    h(
      'div.dock-card.card',
      h('div.quick-actions', h('button.btn.secondary', { type: 'button', onclick: fresh }, 'Start fresh'), h('button.btn.primary', { type: 'button', onclick: () => file.click() }, 'Import a backup')),
    ),
  );
}

/* ---------- Boot ---------- */

/** Hidden on opening: when they were last left hidden, or Hide amounts when opening is on. */
function hiddenOnOpen(state) {
  return state.settings.hideAmounts === true || state.ui.amountsHidden === true;
}

function start(state, { fresh = false } = {}) {
  app.state = state;
  refreshToday();
  setSoundEnabled(state.settings.sound);
  applyTheme(state.settings.theme, false);
  setCurrency(currencyOf(state));
  setAmountsHidden(hiddenOnOpen(state) || Boolean(state.settings.lock));
  app.route = routeFromHash();
  for (const [name, sec] of Object.entries(sections)) sec.hidden = name !== app.route;
  sectionFx(app.route);
  if (!SIDE.has(app.route)) lastTab = app.route;
  updateChrome(app.route);
  renderCurrent();
  renderBanner();
  updateBadge(state, app.today);
  // First launch (nothing saved yet), or a Get started that wasn't finished: Get started.
  if (fresh || state.ui.setupDone === false) return showSetup({ first: true });
  if (state.settings.lock) return lockNow();
  // In view: as the loading screen fades, not behind it.
  afterSplash(() => {
    fireAlerts();
    showDueReview();
  });
}

/* ---------- Lock and hide when away ---------- */

/** The lock screen (figures hidden behind it); on unlock, amounts follow the setting again. */
function lockNow() {
  if (isLocked()) return;
  closeAllSheets();
  closeReview();
  if (!amountsHidden()) {
    setAmountsHidden(true);
    renderCurrent();
  }
  showLock({
    onUnlocked: (how) => {
      if (how?.replaced) return;
      setAmountsHidden(hiddenOnOpen(app.state));
      renderCurrent();
      fireAlerts();
      showDueReview();
    },
  });
}

let awaySince = 0;
function onVisibility() {
  if (!app.state) return;
  if (document.visibilityState === 'hidden') {
    awaySince = Date.now();
    return;
  }
  const away = awaySince ? Date.now() - awaySince : 0;
  awaySince = 0;
  const newDay = refreshToday();
  updateBadge(app.state, app.today);
  if (isSettingUp()) return;
  if (app.state.settings.lock && away >= LOCK_AFTER_MS) return lockNow();
  // Hide amounts "when opening": every return hides them again.
  if (app.state.settings.hideAmounts === true && !amountsHidden()) {
    setAmountsHidden(true);
    renderCurrent();
  } else if (newDay) renderCurrent();
  if (newDay) showDueReview();
}

function wire() {
  armAudio();
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    go(tab.dataset.page);
  });
  document.getElementById('settings-btn').addEventListener('click', () => go('settings'));
  window.addEventListener('popstate', () => app.state && show(routeFromHash()));
  window.addEventListener('scroll', onScroll, { passive: true });
  // The pages' content; the dock's share of the height is checked as the dock changes (watchStack).
  // Watching the body itself, which the dock's padding resizes, made WebKit report a loop.
  new ResizeObserver(updateBounce).observe(document.getElementById('main'));
  window.addEventListener('resize', updateBounce);
  document.addEventListener('visibilitychange', onVisibility);
  // Another open tab changed the save: show its version instead of overwriting it later.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !app.state || e.newValue === null) return;
    const loaded = loadState(localStorage);
    if (loaded.status !== 'ok') return;
    app.state = loaded.state;
    forget();
    refreshToday();
    applyTheme(app.state.settings.theme, false);
    setCurrency(currencyOf(app.state));
    renderCurrent();
  });
}

Object.assign(app, {
  commit,
  go,
  setDock,
  /** Leave Settings for the tab it was opened from. */
  leaveSettings: () => go(lastTab, { push: false }),
  toast: showToast,
  forget,
  toggleAmounts,
  refresh: () => renderCurrent(),
  replaceState(state) {
    // After an import or reset: nothing should count up from the old figures.
    cancelFlight();
    forget();
    setAmountsHidden(hiddenOnOpen(state));
    const ok = commit(state);
    // After a reset, Get started again, as on a first launch.
    if (ok && state.ui.setupDone === false) showSetup({ first: true });
    return ok;
  },
});
app.open.setup = () => showSetup({ first: false });

wire();
watchStack();
prepareFlight();
const loaded = loadState(localStorage);
try {
  if (loaded.status === 'damaged') showDamaged(loaded);
  else start(loaded.state, { fresh: loaded.status === 'new' });
} finally {
  // Even if starting fails, the loading screen goes, so the app never looks frozen behind it.
  liftSplash();
}

navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => watchUpdates(reg, () => splashUp() || isReviewing() || isSettingUp() || isLocked() || root.classList.contains('sheet-open')))
    .catch(() => {});
}
