// Balances, worked out from the records every time.
// Total balance is cash: every entry counts in full. Spending and income (budgets, Insights,
// left per day, the bird's check) count less: only your share of a split, never a balance fix
// or the opening balance, and money paid back to you is not income (FEATURES-2.md §6, §9).
import { sum } from './money.js';
import { inBudgetMonth } from './budgetMonth.js';
import { ADJUST } from './categories.js';

/** What an entry adds to spending: your share of a split, nothing for a balance fix. */
export const spendOf = (e) => (e.type === 'out' && e.categoryId !== ADJUST ? (e.share ?? e.amount) : 0);
/** What an entry adds to income: not a balance fix, not money paid back to you. */
export const incomeOf = (e) => (e.type === 'in' && e.categoryId !== ADJUST && !e.owedId ? e.amount : 0);
/** Entries that count as logging, for streaks and milestones: all but balance fixes. */
export const isLogged = (e) => e.categoryId !== ADJUST;

/** Raw sum of a goal's moves; can dip below zero only if an income with an auto move was deleted later. */
function rawSaved(state, goalId) {
  return sum(state.goalMoves.filter((m) => m.goalId === goalId).map((m) => m.amount));
}

/** Money held by a goal. Never negative. */
export function goalSaved(state, goalId) {
  return Math.max(0, rawSaved(state, goalId));
}

/** Total balance, money reserved for goals, and what's left to spend. Goal money never changes the total. */
export function totals(state) {
  let total = 0;
  for (const e of state.entries) total += e.type === 'in' ? e.amount : -e.amount;
  let reserved = 0;
  for (const g of state.goals) reserved += goalSaved(state, g.id);
  return { total, reserved, available: total - reserved };
}

export function entriesIn(entries, bm) {
  return entries.filter((e) => inBudgetMonth(bm, e.date));
}

/** Spending per category inside a budget month: { food: 72000, … } */
export function spentByCategory(entries, bm) {
  const out = {};
  for (const e of entries) {
    const s = spendOf(e);
    if (!s || !inBudgetMonth(bm, e.date)) continue;
    out[e.categoryId] = (out[e.categoryId] || 0) + s;
  }
  return out;
}

export function periodTotals(entries, bm) {
  let income = 0;
  let spending = 0;
  for (const e of entries) {
    if (!inBudgetMonth(bm, e.date)) continue;
    income += incomeOf(e);
    spending += spendOf(e);
  }
  return { income, spending, net: income - spending };
}

/** Newest first: by date, then by when it was recorded. */
export function sortNewest(list) {
  return [...list].sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
}
