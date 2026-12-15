// Get started (FEATURES-2.md §1): on a first launch, and from Settings → Get started. One step
// a screen, the bird (the logo's sitting pose) talking in the bird check's speech bubble;
// progress dots, Back, Skip and Next at the bottom. Every step after the first can be skipped,
// and a step changes the data only if you changed something in it, so replaying is safe.
import { h, newId, icon } from './dom.js';
import { app } from './ctx.js';
import { shake, swapIn, fadeIn, reshape, changePlace, bubbleHop, typeOut, turnPage, growIn, HOP_OPEN, MS } from './motion.js';
import { amountInput } from './ui.js';
import { isIOS, isInstalled } from './platform.js';
import { parseAmount, toInput, currencySymbol, decimals, sampleIn } from './logic/money.js';
import { currencyOf } from './logic/state.js';
import { totals } from './logic/ledger.js';
import { fixBalance, setSettings, setBudget, setUi, MAX_PRESETS } from './logic/actions.js';
import { isCategory, defaultCategory, categoryName } from './logic/categories.js';
import { planImport } from './logic/backup.js';
import { themeTiles, soundAndFlights, hideSwitch, lockSwitch, currencySelect } from './pages/settings.js';

/** The quick spends on offer (FEATURES-2.md §1, step 5). No prices: those depend on where you
 *  live and what you pay in, so typing one is what turns a suggestion on. */
export const SUGGESTED = [
  { name: 'Lunch', categoryId: 'food' },
  { name: 'Coffee', categoryId: 'food' },
  { name: 'Bus fare', categoryId: 'transport' },
  { name: 'Snacks', categoryId: 'food' },
  { name: 'Groceries', categoryId: 'food' },
];
const LIMITS = ['food', 'transport', 'fun'];
const TOUR = [
  'Tap Spend to log money going out.',
  'I’ll check with you before you go over budget.',
  'Swipe left on any entry to delete it. Back up often in Settings.',
  'If my numbers don’t match your wallet, tap Total to fix them.',
];
const BEHIND = ['.app-header', '#main', '#dock-stack', '.tabs', '.skip'];

let screen = null;
export const isSettingUp = () => screen !== null;

/* ---------- The steps ---------- */

function welcome() {
  return { say: 'Hi, I’m Budget Bird. I’ll help you keep track of your money.', el: null };
}

function install() {
  const step = (n, ic, text) => h('li.setup-howto-step', h('span.setup-howto-n', String(n)), ic ? icon(ic, 'icon ink') : null, h('span', text));
  return {
    say: 'Add me to your Home Screen so Safari keeps your data safe.',
    el: h(
      'ol.setup-howto',
      step(1, 'share', 'Tap Share in Safari’s toolbar.'),
      step(2, 'add-square', 'Tap Add to Home Screen.'),
      step(3, null, 'Open Budget Bird from your Home Screen.'),
    ),
  };
}

function currency() {
  const select = currencySelect(currencyOf(app.state), 'setup-currency');
  select.setAttribute('aria-label', 'Currency');
  const sample = h('p.form-note');
  const show = () => (sample.textContent = `Amounts will look like ${sampleIn(select.value)}.`);
  select.addEventListener('change', show);
  show();
  return {
    say: 'Which currency do you use?',
    el: h('div.setup-form', h('div.setup-currency', select, icon('chevron', 'icon')), sample),
    apply: (state) => ({ state: select.value === currencyOf(state) ? state : setSettings(state, { currency: select.value }) }),
  };
}

function balance() {
  const total = totals(app.state).total;
  const amount = amountInput({ value: total > 0 ? toInput(total) : '', label: 'Money you have now' });
  return {
    say: 'How much money do you have right now?',
    // Which money: what you could spend today, not savings you've put away.
    el: h('div.setup-form', amount.el, h('p.form-note', 'Cash plus the accounts you spend from. It isn’t counted as income.')),
    focus: amount.input,
    apply(state) {
      const typed = amount.input.value.trim();
      if (!typed) return { state };
      const cents = parseAmount(typed);
      if (cents === null) return { error: 'Enter an amount.', at: amount.el };
      const made = fixBalance(state, cents, { id: newId('e'), date: app.today, createdAt: Date.now(), opening: state.entries.length === 0 });
      return made.ok ? { state: made.state } : { error: made.reason, at: amount.el };
    },
  };
}

function monthStart() {
  let day = app.state.settings.monthStartDay;
  const grid = h('div.day-grid', { role: 'radiogroup', aria: { label: 'Day of the month' } });
  const buttons = [];
  for (let d = 1; d <= 31; d++) {
    const b = h('button.day', { type: 'button', role: 'radio', aria: { checked: String(d === day) }, tabIndex: d === day ? 0 : -1 }, String(d));
    b.addEventListener('click', () => pick(d));
    b.addEventListener('keydown', (e) => {
      const to = { ArrowRight: d + 1, ArrowLeft: d - 1, ArrowDown: d + 7, ArrowUp: d - 7 }[e.key];
      if (!to || to < 1 || to > 31) return;
      e.preventDefault();
      pick(to);
      buttons[to - 1].focus();
    });
    buttons.push(b);
    grid.append(b);
  }
  function pick(d) {
    day = d;
    buttons.forEach((b, i) => {
      b.setAttribute('aria-checked', String(i + 1 === d));
      b.tabIndex = i + 1 === d ? 0 : -1;
    });
  }
  return {
    say: 'When does your money usually come in?',
    el: h('div.setup-form', grid, h('p.form-note', 'Your budget month starts on this day. In a shorter month, it starts on the last day.')),
    apply: (state) => ({ state: day === state.settings.monthStartDay ? state : setSettings(state, { monthStartDay: day }) }),
  };
}

function quickSpends() {
  const own = app.state.presets.filter((p) => p.type === 'out');
  const taken = new Set(own.map((p) => p.name.trim().toLocaleLowerCase()));
  const offers = SUGGESTED.filter((s) => !taken.has(s.name.toLocaleLowerCase()));
  const rows = [
    ...own.map((p) => ({ preset: p, on: true, name: p.name, amount: p.amount, categoryId: p.categoryId })),
    ...offers.map((s) => ({ preset: null, on: false, ...s })),
  ];
  const note = h('p.form-note', { role: 'status' }, `Add a price to use one, up to ${MAX_PRESETS}. Tap a name to edit it.`);
  const list = h('div.setup-spends');
  const { symbol, after } = currencySymbol();
  for (const r of rows) {
    const box = h('input', { type: 'checkbox', checked: r.on, aria: { label: `Use ${r.name}` } });
    const name = h('input.setup-spend-name', { type: 'text', maxLength: 80, value: r.name, autocomplete: 'off', aria: { label: 'Name' } });
    const amount = h('input.setup-spend-amount', {
      type: 'text',
      inputMode: decimals() ? 'decimal' : 'numeric',
      value: r.amount ? toInput(r.amount) : '',
      placeholder: '', // empty, not 0.00: a price that looks set reads as one already chosen
      autocomplete: 'off',
      aria: { label: `${r.name} amount` },
    });
    box.addEventListener('change', () => {
      if (box.checked && rows.filter((x) => x.box.checked).length > MAX_PRESETS) {
        box.checked = false;
        note.textContent = `${MAX_PRESETS} is the most.`;
        return shake(note);
      }
      r.row.classList.toggle('on', box.checked);
    });
    // Editing a suggestion turns it on.
    for (const el of [name, amount]) el.addEventListener('input', () => {
      if (!box.checked && rows.filter((x) => x.box.checked).length < MAX_PRESETS) {
        box.checked = true;
        r.row.classList.add('on');
      }
    });
    r.box = box;
    r.nameEl = name;
    r.amountEl = amount;
    const cur = h('span.setup-spend-cur', symbol);
    // The symbol sits right against the price, on whichever side the currency writes it.
    const price = h('span.setup-spend-price', { class: after ? 'after' : '' }, after ? amount : cur, after ? cur : amount);
    r.row = h('div.setup-spend', { class: r.on ? 'on' : '' }, box, h('span.check-box', { aria: { hidden: 'true' } }, icon('check', 'icon')), name, price);
    list.append(r.row);
  }
  return {
    say: 'What do you buy most?',
    el: h('div.setup-form', list, note),
    apply(state) {
      const next = [];
      for (const r of rows) {
        if (!r.box.checked) continue;
        const n = r.nameEl.value.trim();
        const cents = parseAmount(r.amountEl.value);
        if (!n) return { error: 'Give each one a name.', at: r.nameEl };
        if (!cents) return { error: 'Enter an amount.', at: r.amountEl };
        const categoryId = r.preset?.categoryId ?? (isCategory(state, r.categoryId, 'out') ? r.categoryId : defaultCategory(state, 'out'));
        next.push({ id: r.preset?.id ?? newId('p'), name: n, type: 'out', amount: cents, categoryId });
      }
      const same = next.length === own.length && next.every((p, i) => JSON.stringify(p) === JSON.stringify(own[i]));
      if (same) return { state };
      return { state: { ...state, presets: [...next, ...state.presets.filter((p) => p.type !== 'out')] } };
    },
  };
}

function budgets() {
  const cats = LIMITS.filter((id) => isCategory(app.state, id, 'out') && !app.state.categories?.find((c) => c.id === id)?.archived);
  const inputs = cats.map((id) => {
    const limit = app.state.budgets.find((b) => b.categoryId === id)?.limit ?? 0;
    const a = amountInput({ value: limit ? toInput(limit) : '', label: `${categoryName(id, app.state)} limit` });
    a.input.placeholder = ''; // empty means no limit, not 0.00
    return { id, limit, a };
  });
  return {
    say: 'Want limits for any of these?',
    el: h(
      'div.setup-form.setup-limits',
      inputs.map(({ id, a }) => h('div.setup-limit', h('span.setup-limit-name', categoryName(id, app.state)), a.el)),
      h('p.form-note', 'A limit for each month. Leave one empty for no limit.'),
    ),
    apply(state) {
      let next = state;
      for (const { id, limit, a } of inputs) {
        const typed = a.input.value.trim();
        const cents = typed ? parseAmount(typed) : 0;
        if (cents === null) return { error: 'Enter an amount, or leave it empty.', at: a.el };
        if (cents !== limit) next = setBudget(next, id, cents);
      }
      return { state: next };
    },
  };
}

function lookAndFeel(redraw) {
  const s = app.state;
  const tiles = themeTiles(s.settings.theme);
  // A theme tile saves at once; draw the step again so its check moves.
  tiles.addEventListener('click', () => queueMicrotask(redraw));
  return {
    say: 'Make me yours.',
    el: h('div.setup-form', tiles, h('div.card.settings-card', soundAndFlights(s, 'setup'), hideSwitch(s, 'setup'), lockSwitch(s, 'setup'))),
  };
}

/* ---------- The screen ---------- */

/**
 * Show Get started over everything. `first`: a first launch (or one not finished); otherwise
 * a replay from Settings. Either way it ends on Home.
 */
export function showSetup({ first = false } = {}) {
  if (screen) return;
  const steps = [
    { id: 'welcome', build: welcome },
    ...(isIOS() && !isInstalled() ? [{ id: 'install', build: install }] : []),
    { id: 'currency', build: currency },
    { id: 'balance', build: balance },
    { id: 'month', build: monthStart },
    { id: 'spends', build: quickSpends },
    { id: 'budgets', build: budgets },
    { id: 'look', build: lookAndFeel },
    { id: 'tour', build: null },
  ];
  let at = 0;
  let tip = 0;
  let current = null;

  // The words are in .bubble-text for screen readers (and set the bubble's size); what shows is
  // .bubble-type over it, typing them out.
  // The question is the step's heading.
  const bubbleText = h('h2.bubble-text', { tabIndex: -1, aria: { live: 'polite' } });
  const typed = h('span.bubble-type', { aria: { hidden: 'true' } });
  const bird = h('img.setup-bird', { src: './brand/bird-160.png', alt: '', width: 80, height: 83 });
  const bubble = h('div.bubble.setup-bubble', bubbleText, typed);
  const talk = h('div.setup-talk', bird, bubble);
  let body = null;
  let shownLabel = '';
  const error = h('p.form-error', { role: 'alert' });
  const dots = h('div.setup-dots', { aria: { hidden: 'true' } });
  const count = h('p.visually-hidden');
  const back = h('button.btn.secondary', { type: 'button' }, 'Back');
  const skip = h('button.text-btn.setup-skip', { type: 'button' }, 'Skip');
  const next = h('button.btn.primary', { type: 'button' }, 'Next');
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const restore = h('button.btn.secondary', { type: 'button', onclick: () => file.click() }, 'Restore a backup');
  // A replay from Settings can be left: Close on Welcome, and Escape on any step. What earlier
  // steps saved stays saved.
  const leave = h('button.btn.secondary', { type: 'button', onclick: () => close() }, 'Close');
  const buttons = h('div.setup-buttons');

  screen = h(
    'div.setup',
    { role: 'dialog', aria: { modal: 'true', label: 'Get started' }, data: { step: '' } },
    h('div.setup-top', talk),
    h('div.setup-main', error),
    h('div.setup-foot', dots, count, buttons, file),
  );
  const main = screen.querySelector('.setup-main');

  /** Welcome and the tour have the bird in the middle of the screen; the other steps, at the top. */
  const placeOf = (id) => (id === 'welcome' || id === 'tour' ? 'middle' : 'top');
  /** The bubble's tail, on its left side near the bottom. */
  const tail = (r) => [r.left, r.top + r.height - 24];

  /** Lift the shown page out of the layout, where it is and as it looks, to slide away. */
  function liftPage() {
    if (!body) return {};
    const cs = getComputedStyle(body);
    const start = { opacity: Number(cs.opacity), transform: cs.transform };
    for (const a of body.getAnimations()) a.cancel();
    const box = main.getBoundingClientRect();
    const at0 = body.getBoundingClientRect();
    const home = screen.getBoundingClientRect();
    const ghost = h('div.setup-ghost', { aria: { hidden: 'true' }, inert: true });
    Object.assign(ghost.style, { left: `${box.left - home.left}px`, top: `${box.top - home.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    Object.assign(body.style, { left: `${at0.left - box.left}px`, top: `${at0.top - box.top}px`, width: `${at0.width}px` });
    ghost.append(body);
    screen.append(ghost);
    return { ghost, start };
  }

  /** Show the step (and tour tip) we're at. `dir`: 1 going on, -1 going back, 0 the first time. */
  function draw(dir = 0) {
    const step = steps[at];
    const wasPlace = screen.dataset.step ? placeOf(screen.dataset.step) : null;
    const birdFrom = bird.getBoundingClientRect();
    const bubbleFrom = bubble.getBoundingClientRect();
    const oldLabel = shownLabel;
    const oldButtons = [...buttons.children];
    screen.dataset.step = step.id;
    error.textContent = '';
    let say;
    let page;
    if (step.id === 'tour') {
      current = null;
      say = TOUR[tip];
      page = h('div.setup-body', h('p.setup-tip-count', `${tip + 1} of ${TOUR.length}`));
    } else {
      current = step.build(() => draw());
      say = current.say;
      page = h('div.setup-body', ...[current.el].filter(Boolean));
    }
    // A redraw within a step (the look-and-feel switches) changes nothing that shows.
    const turning = dir !== 0 || !body;
    const lifted = dir !== 0 ? liftPage() : {};
    if (body && !lifted.ghost) body.replaceWith(page);
    else main.prepend(page);
    body = page;
    main.scrollTop = 0;
    const retype = bubbleText.textContent !== say;
    bubbleText.textContent = say;

    dots.replaceChildren(...steps.map((_, i) => h('span.setup-dot', { class: i === at ? 'on' : i < at ? 'done' : '' })));
    count.textContent = `Step ${at + 1} of ${steps.length}`;
    const last = step.id === 'tour' && tip === TOUR.length - 1;
    const label = at === 0 ? 'Start' : last ? 'Done' : 'Next';
    shownLabel = label;
    const shown = at === 0 ? [first ? restore : leave, next] : [back, skip, next];
    if (shown.some((b, i) => oldButtons[i] !== b)) buttons.replaceChildren(...shown);

    if (!turning) return;
    // The motion: the page turns, the bird moves if its place changed, the bubble types.
    if (!wasPlace) {
      typeOut(typed, say, { delay: MS.reshape });
      next.textContent = label;
      return;
    }
    turnPage(page, lifted.ghost, dir, { start: lifted.start });
    if (wasPlace !== placeOf(step.id)) {
      changePlace(bird, birdFrom);
      bubbleHop(bubble, bubbleFrom, tail);
      typeOut(typed, say, { delay: HOP_OPEN });
    } else {
      reshape(bird, birdFrom);
      reshape(bubble, bubbleFrom);
      if (retype) typeOut(typed, say, { delay: MS.reshape / 2 });
    }
    if (dots.children[at]) growIn(dots.children[at]);
    if (label !== oldLabel) swapIn(next, oldLabel, label);
    if (oldButtons.length !== shown.length) fadeIn(buttons);
  }

  function go(to) {
    const dir = to < at ? -1 : 1;
    at = Math.max(0, Math.min(steps.length - 1, to));
    if (steps[at].id === 'tour' && to < at) tip = 0;
    draw(dir);
    bubbleText.focus({ preventScroll: true });
  }

  function forward({ apply }) {
    const step = steps[at];
    if (step.id === 'tour') {
      if (apply && tip < TOUR.length - 1) {
        tip++;
        return draw(1);
      }
      return finish();
    }
    if (apply && current?.apply) {
      const r = current.apply(app.state);
      if (r.error) {
        error.textContent = r.error;
        shake(r.at ?? next);
        return;
      }
      if (r.state !== app.state && !app.commit(r.state, { rerender: false })) return;
    }
    go(at + 1);
  }

  function finish() {
    if (app.state.ui.setupDone !== true) app.commit(setUi(app.state, { setupDone: true }), { rerender: false });
    close();
    app.go('home');
    app.refresh();
  }

  function close() {
    screen?.remove();
    screen = null;
    for (const sel of BEHIND) document.querySelector(sel)?.removeAttribute('inert');
    delete document.documentElement.dataset.setup;
  }

  next.addEventListener('click', () => forward({ apply: true }));
  skip.addEventListener('click', () => forward({ apply: false }));
  back.addEventListener('click', () => {
    if (steps[at].id === 'tour' && tip > 0) {
      tip--;
      return draw(-1);
    }
    go(at - 1);
  });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    const plan = planImport(app.state, await f.text());
    if (!plan.ok) {
      error.textContent = plan.reason;
      return shake(restore);
    }
    close();
    app.replaceState(setUi(plan.state, { setupDone: true }));
    app.go('home');
    app.toast('Backup imported.', { check: true });
  });

  if (!first) {
    screen.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close();
    });
  }
  for (const sel of BEHIND) document.querySelector(sel)?.setAttribute('inert', '');
  document.documentElement.dataset.setup = first ? 'first' : 'replay';
  document.body.append(screen);
  draw();
  bubbleText.focus({ preventScroll: true });
}
