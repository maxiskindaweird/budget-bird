// Streaks and milestones. Always worked out from the records; nothing here is stored.
import { addDays, toDayNumber } from './dates.js';
import { budgetMonthFor, shiftBudgetMonth } from './budgetMonth.js';
import { spentByCategory, isLogged } from './ledger.js';
import { goalReached } from './goals.js';

/** Days in a row with at least one entry. Today without an entry yet doesn't break it. */
export function loggingStreak(state, today) {
  const days = new Set(state.entries.filter(isLogged).map((e) => e.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (days.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  const nums = [...days].filter((x) => x <= today).map(toDayNumber).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < nums.length; i++) {
    run = i > 0 && nums[i] === nums[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { current, best };
}

/** A finished budget month counts when every category with a limit stayed within it. */
export function withinLimitsStreak(state, today) {
  if (!state.budgets.length || !state.entries.length) return { current: 0, best: 0, hasLimits: state.budgets.length > 0 };
  const S = state.settings.monthStartDay;
  const first = state.entries.reduce((m, e) => (e.date < m ? e.date : m), state.entries[0].date);
  const firstBm = budgetMonthFor(first, S);
  const months = [];
  for (let bm = shiftBudgetMonth(budgetMonthFor(today, S), -1); bm.start >= firstBm.start; bm = shiftBudgetMonth(bm, -1)) {
    const spent = spentByCategory(state.entries, bm);
    months.push(state.budgets.every((b) => (spent[b.categoryId] || 0) <= b.limit));
    if (months.length > 240) break;
  }
  let current = 0;
  while (current < months.length && months[current]) current++;
  let best = 0;
  let run = 0;
  for (const ok of months) {
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best, hasLimits: true };
}

export function milestones(state, today) {
  const log = loggingStreak(state, today);
  const limits = withinLimitsStreak(state, today);
  const putAside = state.goalMoves.filter((m) => m.amount > 0).reduce((a, m) => a + m.amount, 0);
  // have of need: how far along each one is (need 1: it happens or it doesn't).
  const step = (id, label, have, need) => ({ id, label, have: Math.min(have, need), need, done: have >= need });
  return [
    step('first-entry', 'First entry', state.entries.length, 1),
    step('streak-7', '7 days logged in a row', log.best, 7),
    step('month-in-limits', 'A month within every limit', limits.best, 1),
    step('first-saving', 'First money put into a goal', putAside > 0 ? 1 : 0, 1),
    step('goal-reached', 'A goal reached', state.goals.some((g) => goalReached(state, g)) ? 1 : 0, 1),
    step('streak-30', '30 days logged in a row', log.best, 30),
    step('three-in-limits', '3 months within every limit', limits.best, 3),
    step('entries-100', '100 entries', state.entries.length, 100),
  ];
}
