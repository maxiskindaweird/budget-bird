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
  return [
    { id: 'first-entry', label: 'First entry', done: state.entries.length > 0 },
    { id: 'streak-7', label: '7 days logged in a row', done: log.best >= 7 },
    { id: 'month-in-limits', label: 'A month within every limit', done: limits.best >= 1 },
    { id: 'first-saving', label: 'First money put into a goal', done: putAside > 0 },
    { id: 'goal-reached', label: 'A goal reached', done: state.goals.some((g) => goalReached(state, g)) },
    { id: 'streak-30', label: '30 days logged in a row', done: log.best >= 30 },
    { id: 'three-in-limits', label: '3 months within every limit', done: limits.best >= 3 },
    { id: 'entries-100', label: '100 entries', done: state.entries.length >= 100 },
  ];
}
