// The save format (version 1) and a full validator. Validation is strict: a save or
// backup either passes every check or is not used at all.
import { isPositiveCents } from './money.js';
import { isValidDate } from './dates.js';
import { isCategory, ADJUST, OWED, NAME_MAX, isHidden } from './categories.js';
import { validStartDay } from './budgetMonth.js';
import { isB64url } from './webauthn.js';
import { isCurrency, guessCurrency, LEGACY_CURRENCY } from './currency.js';

export const VERSION = 1;
export const THEMES = ['budget-bird', 'apple-dark', 'harbour-night'];

/** A new save. Its currency is a first guess from the phone's region, asked about in Get started. */
export function defaultState({ currency = guessCurrency() } = {}) {
  return {
    version: VERSION,
    settings: { theme: 'budget-bird', currency, sound: true, flights: true, askOver: true, monthStartDay: 1, hideAmounts: false, badge: false, lock: null },
    entries: [],
    presets: [],
    budgets: [],
    bills: [],
    goals: [],
    goalMoves: [],
    autoSave: { enabled: false, goalId: null, percent: 10 },
    ui: { alertsShown: [], dismissed: [], bannerDone: false, lastBackupAt: null, setupDone: false },
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v, max = 200) => typeof v === 'string' && v.length <= max;
const isName = (v) => isStr(v, 80) && v.trim().length > 0;
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;
const isTime = (v) => Number.isSafeInteger(v) && v >= 0;

function uniqueIds(list, label, errors) {
  const seen = new Set();
  for (const item of list) {
    if (seen.has(item.id)) errors.push(`${label}: duplicate id ${item.id}`);
    seen.add(item.id);
  }
}

/** Returns a list of problems; empty means the state is valid. */
export function validateState(s) {
  const errors = [];
  if (!isObj(s)) return ['Not a Budget Bird save.'];
  if (s.version !== VERSION) return [`Unsupported version: ${s.version}`];

  const st = s.settings;
  if (!isObj(st)) errors.push('settings missing');
  else {
    if (!THEMES.includes(st.theme)) errors.push('settings.theme');
    // Optional: a save from before it was asked about is in HK$ (see currencyOf).
    if (st.currency !== undefined && !isCurrency(st.currency)) errors.push('settings.currency');
    if (typeof st.sound !== 'boolean') errors.push('settings.sound');
    // Saves from before the bird flew have no `flights`; they fly (on by default).
    if (st.flights !== undefined && typeof st.flights !== 'boolean') errors.push('settings.flights');
    // Nor `askOver` (the bird asks before you go over budget): on by default.
    if (st.askOver !== undefined && typeof st.askOver !== 'boolean') errors.push('settings.askOver');
    if (!validStartDay(st.monthStartDay)) errors.push('settings.monthStartDay');
    // Added later, so optional (FEATURES-2.md): hide amounts, the icon badge, the Face ID lock.
    if (st.hideAmounts !== undefined && typeof st.hideAmounts !== 'boolean') errors.push('settings.hideAmounts');
    if (st.badge !== undefined && typeof st.badge !== 'boolean') errors.push('settings.badge');
    if (st.lock !== undefined && st.lock !== null && !(isObj(st.lock) && isB64url(st.lock.id) && isB64url(st.lock.key))) errors.push('settings.lock');
  }

  for (const key of ['entries', 'presets', 'budgets', 'bills', 'goals', 'goalMoves']) {
    if (!Array.isArray(s[key])) errors.push(`${key} missing`);
  }
  // Your own categories and money owed came later too: a save without them uses the built-in
  // categories and owes nothing.
  if (s.categories !== undefined && !Array.isArray(s.categories)) errors.push('categories');
  if (s.owed !== undefined && !Array.isArray(s.owed)) errors.push('owed');
  if (errors.length) return errors;

  (s.categories ?? []).forEach((c, i) => {
    const at = `categories[${i}]`;
    if (!isObj(c) || !isId(c.id) || isHidden(c.id) || (c.type !== 'in' && c.type !== 'out')) return errors.push(at);
    if (!(typeof c.name === 'string' && c.name.trim().length > 0 && c.name.trim().length <= NAME_MAX)) errors.push(`${at}.name`);
    if (c.archived !== undefined && typeof c.archived !== 'boolean') errors.push(`${at}.archived`);
  });
  uniqueIds(s.categories ?? [], 'categories', errors);

  const owedById = new Map((s.owed ?? []).filter(isObj).map((o) => [o.id, o]));
  s.entries.forEach((e, i) => {
    const at = `entries[${i}]`;
    if (!isObj(e)) return errors.push(at);
    if (!isId(e.id)) errors.push(`${at}.id`);
    if (e.type !== 'in' && e.type !== 'out') errors.push(`${at}.type`);
    if (!isName(e.name)) errors.push(`${at}.name`);
    if (!isPositiveCents(e.amount)) errors.push(`${at}.amount`);
    // A balance fix may go either way; money paid back to you uses the hidden Owed category.
    const catOk =
      e.categoryId === ADJUST ? e.share === undefined && e.owedId === undefined && e.billId === undefined
      : e.categoryId === OWED ? e.type === 'in' && e.owedId !== undefined
      : isCategory(s, e.categoryId, e.type);
    if (!catOk) errors.push(`${at}.categoryId`);
    if (!isValidDate(e.date)) errors.push(`${at}.date`);
    if (!isStr(e.note, 500)) errors.push(`${at}.note`);
    if (!isTime(e.createdAt)) errors.push(`${at}.createdAt`);
    if (e.billId !== undefined) {
      if (!isId(e.billId) || !isValidDate(e.dueDate) || e.type !== 'out') errors.push(`${at}.bill`);
    }
    if (e.share !== undefined && !(e.type === 'out' && e.billId === undefined && Number.isSafeInteger(e.share) && e.share >= 0 && e.share < e.amount)) {
      errors.push(`${at}.share`);
    }
    if (e.owedId !== undefined) {
      const item = owedById.get(e.owedId);
      const fits = item && (item.dir === 'in' ? e.type === 'in' && e.categoryId === OWED : e.type === 'out' && e.categoryId !== OWED);
      if (!fits || e.share !== undefined || e.billId !== undefined) errors.push(`${at}.owedId`);
    }
  });
  uniqueIds(s.entries, 'entries', errors);

  const spends = new Map(s.entries.filter((e) => isObj(e) && e.type === 'out').map((e) => [e.id, e]));
  (s.owed ?? []).forEach((o, i) => {
    const at = `owed[${i}]`;
    if (!isObj(o) || !isId(o.id) || (o.dir !== 'in' && o.dir !== 'out')) return errors.push(at);
    if (!isStr(o.person, 40) || (o.dir === 'out' && !o.person.trim())) errors.push(`${at}.person`);
    if (!isPositiveCents(o.amount)) errors.push(`${at}.amount`);
    if (!isValidDate(o.date)) errors.push(`${at}.date`);
    if (!isTime(o.createdAt)) errors.push(`${at}.createdAt`);
    if (o.note !== undefined && !isStr(o.note, 500)) errors.push(`${at}.note`);
    if (o.dir === 'out' && !isCategory(s, o.categoryId, 'out')) errors.push(`${at}.categoryId`);
    if (o.entryId !== undefined && !(o.dir === 'in' && spends.get(o.entryId)?.share !== undefined)) errors.push(`${at}.entryId`);
  });
  uniqueIds(s.owed ?? [], 'owed', errors);

  s.presets.forEach((p, i) => {
    const at = `presets[${i}]`;
    if (!isObj(p) || !isId(p.id) || !isName(p.name) || (p.type !== 'in' && p.type !== 'out')) return errors.push(at);
    if (!isPositiveCents(p.amount)) errors.push(`${at}.amount`);
    if (!isCategory(s, p.categoryId, p.type)) errors.push(`${at}.categoryId`);
  });
  uniqueIds(s.presets, 'presets', errors);

  const budgetCats = new Set();
  s.budgets.forEach((b, i) => {
    const at = `budgets[${i}]`;
    if (!isObj(b) || !isCategory(s, b.categoryId, 'out') || !isPositiveCents(b.limit)) return errors.push(at);
    if (budgetCats.has(b.categoryId)) errors.push(`${at} duplicate category`);
    budgetCats.add(b.categoryId);
  });

  s.bills.forEach((b, i) => {
    const at = `bills[${i}]`;
    if (!isObj(b) || !isId(b.id) || !isName(b.name)) return errors.push(at);
    if (!isPositiveCents(b.amount)) errors.push(`${at}.amount`);
    if (!isCategory(s, b.categoryId, 'out')) errors.push(`${at}.categoryId`);
    if (!isValidDate(b.start)) errors.push(`${at}.start`);
    const ev = b.every;
    if (!isObj(ev) || !['week', 'month', 'year'].includes(ev.unit) || !(Number.isInteger(ev.n) && ev.n >= 1 && ev.n <= 12)) errors.push(`${at}.every`);
    if (!Array.isArray(b.skipped) || !b.skipped.every(isValidDate)) errors.push(`${at}.skipped`);
  });
  uniqueIds(s.bills, 'bills', errors);

  const goalIds = new Set();
  s.goals.forEach((g, i) => {
    const at = `goals[${i}]`;
    if (!isObj(g) || !isId(g.id) || !isName(g.name)) return errors.push(at);
    if (!isPositiveCents(g.target)) errors.push(`${at}.target`);
    if (g.deadline !== null && !isValidDate(g.deadline)) errors.push(`${at}.deadline`);
    goalIds.add(g.id);
  });
  uniqueIds(s.goals, 'goals', errors);

  const incomeIds = new Set(s.entries.filter((e) => e.type === 'in').map((e) => e.id));
  const autoEntries = new Set();
  s.goalMoves.forEach((m, i) => {
    const at = `goalMoves[${i}]`;
    if (!isObj(m) || !isId(m.id)) return errors.push(at);
    if (!goalIds.has(m.goalId)) errors.push(`${at}.goalId points at no goal`);
    if (!(Number.isSafeInteger(m.amount) && m.amount !== 0)) errors.push(`${at}.amount`);
    if (!isValidDate(m.date)) errors.push(`${at}.date`);
    if (!isTime(m.createdAt)) errors.push(`${at}.createdAt`);
    if (m.entryId !== undefined) {
      if (!incomeIds.has(m.entryId)) errors.push(`${at}.entryId points at no income`);
      if (autoEntries.has(m.entryId)) errors.push(`${at} second automatic move for one income`);
      autoEntries.add(m.entryId);
      if (!(Number.isInteger(m.percent) && m.percent >= 1 && m.percent <= 100) || m.amount < 0) errors.push(`${at}.percent`);
    }
  });
  uniqueIds(s.goalMoves, 'goalMoves', errors);

  const a = s.autoSave;
  if (!isObj(a) || typeof a.enabled !== 'boolean' || !(Number.isInteger(a.percent) && a.percent >= 1 && a.percent <= 100)) {
    errors.push('autoSave');
  } else {
    if (a.goalId !== null && !goalIds.has(a.goalId)) errors.push('autoSave.goalId points at no goal');
    if (a.enabled && a.goalId === null) errors.push('autoSave is on without a goal');
  }

  const u = s.ui;
  if (
    !isObj(u) ||
    !Array.isArray(u.alertsShown) ||
    !u.alertsShown.every((k) => typeof k === 'string') ||
    !Array.isArray(u.dismissed) ||
    !u.dismissed.every((k) => typeof k === 'string') ||
    typeof u.bannerDone !== 'boolean' ||
    !(u.lastBackupAt === null || isTime(u.lastBackupAt)) ||
    !(u.setupDone === undefined || typeof u.setupDone === 'boolean') ||
    !(u.amountsHidden === undefined || typeof u.amountsHidden === 'boolean')
  ) {
    errors.push('ui');
  }
  return errors;
}

/** The save's currency. One from before the setting existed is in HK$. */
export const currencyOf = (state) => state.settings.currency ?? LEGACY_CURRENCY;
