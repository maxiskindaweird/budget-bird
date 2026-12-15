// What Home and Goals point out. Home lists only what needs action now (bills overdue or due
// within 3 days, budgets at 80% or more); Goals shows one line for the goal that's behind.
import { billsByDue } from './bills.js';
import { budgetMonthFor } from './budgetMonth.js';
import { spentByCategory, totals } from './ledger.js';
import { levelFor } from './alerts.js';
import { monthlySuggestion } from './goals.js';
import { diffDays } from './dates.js';
import { categoryName } from './categories.js';

export const ATTENTION_MAX = 2;
export const DUE_SOON_DAYS = 3;

/** At most two items: goals holding more than the total first (that money doesn't exist),
 *  then bills (overdue, then soonest), then the fullest budgets. */
export function needsAttention(state, today) {
  const out = [];
  const t = totals(state);
  if (t.reserved > 0 && t.total < t.reserved) out.push({ kind: 'short', short: t.reserved - t.total });
  for (const { bill, due, overdue } of billsByDue(state, today)) {
    const days = diffDays(today, due);
    if (overdue || days <= DUE_SOON_DAYS) out.push({ kind: 'bill', id: bill.id, name: bill.name, due, overdue, days });
  }
  const bm = budgetMonthFor(today, state.settings.monthStartDay);
  const spent = spentByCategory(state.entries, bm);
  const budgets = state.budgets
    .map((b) => ({ id: b.categoryId, spent: spent[b.categoryId] || 0, limit: b.limit }))
    .map((b) => ({ ...b, level: levelFor(b.spent, b.limit) }))
    .filter((b) => b.level)
    .sort((a, b) => b.spent * a.limit - a.spent * b.limit || a.id.localeCompare(b.id));
  for (const b of budgets) out.push({ kind: 'budget', name: categoryName(b.id, state), ...b });
  return out.slice(0, ATTENTION_MAX);
}

/** The first goal with a deadline that still needs money this budget month, and how much. */
export function goalNudge(state, today) {
  const bm = budgetMonthFor(today, state.settings.monthStartDay);
  for (const g of state.goals) {
    const plan = monthlySuggestion(state, g, today);
    if (!plan?.perMonth) continue;
    const inThisMonth = state.goalMoves
      .filter((m) => m.goalId === g.id && m.date >= bm.start && m.date <= bm.end)
      .reduce((a, m) => a + m.amount, 0);
    if (inThisMonth < plan.perMonth) return { goalId: g.id, name: g.name, amount: plan.perMonth - Math.max(0, inThisMonth) };
  }
  return null;
}
