// A budget month runs from the "Month starts on" day to the day before the next one.
// In a month too short for the start day, the start moves to that month's last day.
import { parseISO, toISO, daysInMonth, addDays, diffDays, shiftMonth, MONTHS } from './dates.js';

export function validStartDay(s) {
  return Number.isInteger(s) && s >= 1 && s <= 31;
}

function startIn(y, m, startDay) {
  return toISO(y, m, Math.min(startDay, daysInMonth(y, m)));
}

/** The budget month containing `date`. */
export function budgetMonthFor(date, startDay = 1) {
  const S = validStartDay(startDay) ? startDay : 1;
  const { y, m } = parseISO(date);
  let sy = y;
  let sm = m;
  let start = startIn(y, m, S);
  if (date < start) {
    [sy, sm] = shiftMonth(y, m, -1);
    start = startIn(sy, sm, S);
  }
  const [ny, nm] = shiftMonth(sy, sm, 1);
  const end = addDays(startIn(ny, nm, S), -1);
  return { start, end, startDay: S };
}

/** The budget month n periods away (negative = earlier). */
export function shiftBudgetMonth(bm, n) {
  const { y, m } = parseISO(bm.start);
  const [sy, sm] = shiftMonth(y, m, n);
  return budgetMonthFor(startIn(sy, sm, bm.startDay), bm.startDay);
}

export const inBudgetMonth = (bm, date) => date >= bm.start && date <= bm.end;

/** Days left including today. */
export const daysLeft = (bm, today) => Math.max(0, diffDays(today, bm.end) + 1);

export const lengthOf = (bm) => diffDays(bm.start, bm.end) + 1;

/** "15 Dec to 14 Jan", or "1 to 31 Dec" when the period sits inside one month. No dashes: plain words read the same aloud. */
export function budgetMonthLabel(bm) {
  const a = parseISO(bm.start);
  const b = parseISO(bm.end);
  if (a.y === b.y && a.m === b.m) return `${a.d} to ${b.d} ${MONTHS[a.m - 1]}`;
  return `${a.d} ${MONTHS[a.m - 1]} to ${b.d} ${MONTHS[b.m - 1]}`;
}

/** Short name for charts: the month the period mostly covers ("Dec"). */
export function budgetMonthShortName(bm) {
  const a = parseISO(bm.start);
  if (a.d <= 15) return MONTHS[a.m - 1];
  const [, nm] = shiftMonth(a.y, a.m, 1);
  return MONTHS[nm - 1];
}

/** The last n budget months ending with the one containing `today`, oldest first. */
export function recentBudgetMonths(today, startDay, n) {
  const current = budgetMonthFor(today, startDay);
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(shiftBudgetMonth(current, -i));
  return out;
}
