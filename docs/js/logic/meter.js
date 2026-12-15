// The This month meter (FEATURES-2.md §7), in the style of a usage limit:
//   This month                     62% used
//   [==============----------------]
//   Resets in 12 days · $88 a day within limits
// It counts only spending in categories that have a limit (Max, 2026-12-15), so it always
// agrees with the limit rows under it: spending with no limit can't turn it red.
// Worked out on the phone's own clock: the budget month resets at 00:00 local time on its
// start day, wherever you are.
import { toISO } from './dates.js';
import { budgetMonthFor, daysLeft } from './budgetMonth.js';
import { spentByCategory } from './ledger.js';
import { divFloor } from './money.js';
import { isCategory } from './categories.js';

/** The local date and the minutes past local midnight at `ms`. */
export function localClock(ms) {
  const d = new Date(ms);
  return { date: toISO(d.getFullYear(), d.getMonth() + 1, d.getDate()), minutes: d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 };
}

/** The total of every limit on an active spending category. */
export function totalLimits(state) {
  let total = 0;
  for (const b of state.budgets) if (isCategory(state, b.categoryId, 'out')) total += b.limit;
  return total;
}

/**
 * → null when no limit is set, else { bm, limit, spent, percent (whole, rounded down), days
 * (left, today included), perDay (whole units of money, in cents), over (cents past the total),
 * fraction (0–1, for the bar), resets ('Resets in 12 days', 'Resets tomorrow', 'Resets in 5 hr') }.
 * On the last day it says tomorrow until noon, then counts the hours.
 */
export function monthMeter(state, nowMs) {
  const limit = totalLimits(state);
  if (!limit) return null;
  const { date, minutes } = localClock(nowMs);
  const bm = budgetMonthFor(date, state.settings.monthStartDay);
  const byCategory = spentByCategory(state.entries, bm);
  let spent = 0;
  for (const b of state.budgets) if (isCategory(state, b.categoryId, 'out')) spent += byCategory[b.categoryId] || 0;
  const days = Math.max(1, daysLeft(bm, date));
  const left = limit - spent;
  const perDay = left > 0 ? divFloor(divFloor(left, days), 100) * 100 : 0;
  let resets;
  if (days > 1) resets = `Resets in ${days} days`;
  else {
    const hours = Math.max(1, Math.ceil((24 * 60 - minutes) / 60));
    resets = hours > 12 ? 'Resets tomorrow' : `Resets in ${hours} hr`;
  }
  return {
    bm,
    limit,
    spent,
    percent: divFloor(spent * 100, limit),
    days,
    perDay,
    over: left < 0 ? -left : 0,
    fraction: Math.min(1, spent / limit),
    resets,
  };
}
