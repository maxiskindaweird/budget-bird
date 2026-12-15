// Every change to the records is a pure function: (state, input) → new state.
// The UI supplies ids and timestamps so these stay deterministic and testable.
import { applyAutoSave, autoSaveProblem } from './goals.js';
import { THEMES } from './state.js';
import { validStartDay } from './budgetMonth.js';
import { isB64url } from './webauthn.js';
import { MAX_CENTS } from './money.js';
import { isCurrency } from './currency.js';
import { totals } from './ledger.js';
import {
  ADJUST,
  DEFAULT_CATEGORIES,
  MAX_ACTIVE,
  allCategories,
  activeCount,
  categoryInUse,
  findCategory,
  nameProblem,
} from './categories.js';

/* ---------- Entries ---------- */

export function addEntry(state, entry, ids) {
  const next = { ...state, entries: [...state.entries, entry] };
  return entry.type === 'in' ? applyAutoSave(next, entry, ids) : next;
}

export function updateEntry(state, entry) {
  const next = { ...state, entries: state.entries.map((e) => (e.id === entry.id ? entry : e)) };
  const hasAuto = next.goalMoves.some((m) => m.entryId === entry.id);
  return hasAuto ? applyAutoSave(next, entry, {}) : next;
}

/** Delete an entry with what hangs off it: its automatic goal saving and, for a split spend,
 *  what people owe for it and anything they've paid back. */
export function deleteEntry(state, id) {
  return takeEntry(state, id).state;
}

/** deleteEntry, keeping what went so Undo can put it back exactly. */
export function takeEntry(state, id) {
  const entry = state.entries.find((e) => e.id === id);
  if (!entry) return { state, removed: null };
  const owed = (state.owed ?? []).filter((o) => o.entryId === id);
  const owedIds = new Set(owed.map((o) => o.id));
  const payments = state.entries.filter((e) => owedIds.has(e.owedId));
  const moves = state.goalMoves.filter((m) => m.entryId === id);
  const next = {
    ...state,
    entries: state.entries.filter((e) => e.id !== id && !owedIds.has(e.owedId)),
    goalMoves: state.goalMoves.filter((m) => m.entryId !== id),
  };
  if (state.owed) next.owed = state.owed.filter((o) => o.entryId !== id);
  return { state: next, removed: { entry, moves, owed, payments } };
}

/** Undo takeEntry. Anything already back (Undo pressed twice) is left alone. */
export function putBackEntry(state, { entry, moves, owed, payments }) {
  if (state.entries.some((e) => e.id === entry.id)) return state;
  const next = { ...state, entries: [...state.entries, entry, ...payments], goalMoves: [...state.goalMoves, ...moves] };
  if (owed.length || state.owed) next.owed = [...(state.owed ?? []), ...owed];
  return next;
}

/* ---------- Fix my balance (FEATURES-2.md §9) ---------- */

/**
 * Make Total balance read `actual` with one Balance adjustment entry (+ or −) in the hidden
 * Adjustment category. It never counts as income or spending. The same amount → no change.
 * `opening` names it Opening balance (Get started). → { ok, state, entry } or { ok: false, reason }.
 */
export function fixBalance(state, actual, { id, date, createdAt, opening = false }) {
  if (!Number.isSafeInteger(actual) || Math.abs(actual) > MAX_CENTS) return { ok: false, reason: 'Enter an amount.' };
  const diff = actual - totals(state).total;
  if (!diff) return { ok: true, state, entry: null };
  const entry = {
    id,
    type: diff > 0 ? 'in' : 'out',
    name: opening ? 'Opening balance' : 'Balance adjustment',
    amount: Math.abs(diff),
    categoryId: ADJUST,
    date,
    note: '',
    createdAt,
  };
  return { ok: true, entry, state: { ...state, entries: [...state.entries, entry] } };
}

/* ---------- Categories (FEATURES-2.md §4) ---------- */

/** The save's own list, made from the built-in one the first time you change anything. */
const ownList = (state) => (state.categories ?? DEFAULT_CATEGORIES).map((c) => ({ ...c }));

export function addCategory(state, { id, type, name }) {
  if (activeCount(state) >= MAX_ACTIVE) return { ok: false, reason: `You can have ${MAX_ACTIVE} categories at most. Archive one first.` };
  const problem = nameProblem(state, type, name);
  if (problem) return { ok: false, reason: problem };
  if (findCategory(state, id)) return { ok: false, reason: 'Try again.' };
  return { ok: true, state: { ...state, categories: [...ownList(state), { id, type, name: name.trim() }] } };
}

export function renameCategory(state, id, name) {
  const c = findCategory(state, id);
  if (!c) return { ok: false, reason: 'This category was deleted.' };
  const problem = nameProblem(state, c.type, name, id);
  if (problem) return { ok: false, reason: problem };
  return { ok: true, state: { ...state, categories: ownList(state).map((x) => (x.id === id ? { ...x, name: name.trim() } : x)) } };
}

/** Move a category to `index` among the categories of its type (as listed, archived included). */
export function moveCategory(state, id, index) {
  const list = ownList(state);
  const c = list.find((x) => x.id === id);
  if (!c) return state;
  const same = list.filter((x) => x.type === c.type && x.id !== id);
  const to = Math.max(0, Math.min(same.length, index));
  same.splice(to, 0, c);
  let k = 0;
  const merged = list.map((x) => (x.type === c.type ? same[k++] : x));
  return { ...state, categories: merged };
}

/** Archive: out of the pickers, history kept, its limit removed. Restore brings it back (within 20). */
export function archiveCategory(state, id) {
  const c = findCategory(state, id);
  if (!c || c.archived) return state;
  if (allCategories(state).filter((x) => x.type === c.type && !x.archived).length <= 1) return state;
  return {
    ...state,
    categories: ownList(state).map((x) => (x.id === id ? { ...x, archived: true } : x)),
    budgets: state.budgets.filter((b) => b.categoryId !== id),
  };
}

export function restoreCategory(state, id) {
  const c = findCategory(state, id);
  if (!c || !c.archived) return { ok: true, state };
  if (activeCount(state) >= MAX_ACTIVE) return { ok: false, reason: `You can have ${MAX_ACTIVE} categories at most. Archive one first.` };
  const problem = nameProblem({ categories: allCategories(state).filter((x) => x.id !== id) }, c.type, c.name);
  const categories = ownList(state).map((x) => {
    if (x.id !== id) return x;
    const { archived: _a, ...rest } = x;
    return problem ? { ...rest, name: `${rest.name.slice(0, 20)} (2)` } : rest;
  });
  return { ok: true, state: { ...state, categories } };
}

/** Delete only a category nothing has ever used; otherwise the answer is to archive it. */
export function deleteCategory(state, id) {
  const c = findCategory(state, id);
  if (!c) return { ok: true, state };
  if (categoryInUse(state, id)) return { ok: false, reason: 'This category has been used, so it can only be archived.', archive: true };
  if (!c.archived && allCategories(state).filter((x) => x.type === c.type && !x.archived).length <= 1) {
    return { ok: false, reason: 'Keep at least one category.' };
  }
  return {
    ok: true,
    state: { ...state, categories: ownList(state).filter((x) => x.id !== id), budgets: state.budgets.filter((b) => b.categoryId !== id) },
  };
}

/* ---------- Presets (quick spends) ---------- */

/** At most 6 of each type: quick spends, and quick income where an old save has it. */
export const MAX_PRESETS = 6;
export const canAddPreset = (state, type) => state.presets.filter((p) => p.type === type).length < MAX_PRESETS;

/** Adds the preset, or returns the state unchanged if there are 6 of its type already. */
export function addPreset(state, preset) {
  if (!canAddPreset(state, preset.type)) return state;
  return { ...state, presets: [...state.presets, preset] };
}

/** Swap a preset with its neighbour of the same type: dir -1 moves it up, +1 down. */
export function movePreset(state, id, dir) {
  const at = state.presets.findIndex((p) => p.id === id);
  if (at < 0) return state;
  const type = state.presets[at].type;
  let to = at + dir;
  while (to >= 0 && to < state.presets.length && state.presets[to].type !== type) to += dir;
  if (to < 0 || to >= state.presets.length) return state;
  const presets = [...state.presets];
  [presets[at], presets[to]] = [presets[to], presets[at]];
  return { ...state, presets };
}
export function updatePreset(state, preset) {
  return { ...state, presets: state.presets.map((p) => (p.id === preset.id ? preset : p)) };
}
export function deletePreset(state, id) {
  return { ...state, presets: state.presets.filter((p) => p.id !== id) };
}

/* ---------- Budgets ---------- */

/** A limit of 0 or null removes the category's limit. */
export function setBudget(state, categoryId, limit) {
  const others = state.budgets.filter((b) => b.categoryId !== categoryId);
  if (!limit) return { ...state, budgets: others };
  const existing = state.budgets.findIndex((b) => b.categoryId === categoryId);
  const budgets = [...state.budgets];
  if (existing >= 0) budgets[existing] = { categoryId, limit };
  else budgets.push({ categoryId, limit });
  return { ...state, budgets };
}

/* ---------- Bills ---------- */

export function addBill(state, bill) {
  return { ...state, bills: [...state.bills, { skipped: [], ...bill }] };
}
export function updateBill(state, bill) {
  return { ...state, bills: state.bills.map((b) => (b.id === bill.id ? { ...b, ...bill } : b)) };
}
/** Past payments stay in the history as ordinary spending. */
export function deleteBill(state, id) {
  return { ...state, bills: state.bills.filter((b) => b.id !== id) };
}

/* ---------- Goals ---------- */

export function addGoal(state, goal) {
  return { ...state, goals: [...state.goals, goal] };
}
export function updateGoal(state, goal) {
  return { ...state, goals: state.goals.map((g) => (g.id === goal.id ? { ...g, ...goal } : g)) };
}
/** Deleting a goal releases its money back to available and switches off a rule that used it. */
export function deleteGoal(state, id) {
  const autoSave = state.autoSave.goalId === id ? { ...state.autoSave, enabled: false, goalId: null } : state.autoSave;
  return {
    ...state,
    goals: state.goals.filter((g) => g.id !== id),
    goalMoves: state.goalMoves.filter((m) => m.goalId !== id),
    autoSave,
  };
}

export function setAutoSave(state, rule) {
  const next = { ...state.autoSave, ...rule };
  const problem = autoSaveProblem(state, next);
  if (problem) return { ok: false, reason: problem };
  return { ok: true, state: { ...state, autoSave: next } };
}

/* ---------- Settings and UI memory ---------- */

export function setSettings(state, patch) {
  const settings = { ...state.settings, ...patch };
  const optional = (v) => v === undefined || typeof v === 'boolean';
  const flagsOk = [settings.flights, settings.askOver, settings.hideAmounts, settings.badge].every(optional);
  const lockOk = settings.lock === undefined || settings.lock === null || (isB64url(settings.lock?.id) && isB64url(settings.lock?.key));
  const currencyOk = settings.currency === undefined || isCurrency(settings.currency);
  if (!THEMES.includes(settings.theme) || !currencyOk || typeof settings.sound !== 'boolean' || !flagsOk || !lockOk || !validStartDay(settings.monthStartDay)) {
    return state;
  }
  return { ...state, settings };
}

export function dismiss(state, key) {
  if (state.ui.dismissed.includes(key)) return state;
  return { ...state, ui: { ...state.ui, dismissed: [...state.ui.dismissed, key] } };
}

export function setUi(state, patch) {
  return { ...state, ui: { ...state.ui, ...patch } };
}
