// Insights views, worked out from the records each time.
import { periodTotals, spentByCategory, entriesIn, spendOf, isLogged } from './ledger.js';
import { levelFor } from './alerts.js';
import { budgetMonthFor, shiftBudgetMonth, recentBudgetMonths, budgetMonthShortName, inBudgetMonth } from './budgetMonth.js';
import { addDays, diffDays, formatShort, toDayNumber } from './dates.js';
import { formatMoney, divFloor } from './money.js';
import { categoryName } from './categories.js';

export function monthView(state, bm) {
  const { income, spending, net } = periodTotals(state.entries, bm);
  const spent = spentByCategory(state.entries, bm);
  const byCategory = Object.entries(spent)
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount || a.categoryId.localeCompare(b.categoryId));
  const limits = state.budgets.map((b) => {
    const s = spent[b.categoryId] || 0;
    return { categoryId: b.categoryId, limit: b.limit, spent: s, level: levelFor(s, b.limit) };
  });
  return { income, spending, net, byCategory, limits };
}

function spendingBetween(entries, from, to) {
  let total = 0;
  for (const e of entries) if (e.date >= from && e.date <= to) total += spendOf(e);
  return total;
}

/** Up to three short sentences worth knowing about a budget month. */
export function worthNoticing(state, bm, today) {
  const out = [];
  const view = monthView(state, bm);
  const isCurrent = inBudgetMonth(bm, today);
  const lastDay = isCurrent ? today : bm.end;

  const over = view.limits.filter((l) => l.level === 'over');
  if (over.length === 1) {
    out.push(`${categoryName(over[0].categoryId, state)} is over its limit by ${formatMoney(over[0].spent - over[0].limit, { compact: true })}.`);
  } else if (over.length > 1) {
    out.push(`${over.length} categories are over their limits.`);
  }

  const prev = shiftBudgetMonth(bm, -1);
  const elapsed = diffDays(bm.start, lastDay);
  const prevSoFar = spendingBetween(state.entries, prev.start, addDays(prev.start, elapsed) > prev.end ? prev.end : addDays(prev.start, elapsed));
  const nowSoFar = spendingBetween(state.entries, bm.start, lastDay);
  const prevHasData = state.entries.some((e) => isLogged(e) && inBudgetMonth(prev, e.date));
  if (prevHasData && prevSoFar > 0) {
    const diff = nowSoFar - prevSoFar;
    if (Math.abs(diff) * 10 >= prevSoFar) {
      const when = isCurrent ? 'than at this point last month' : 'than the month before';
      out.push(`You spent ${formatMoney(Math.abs(diff), { compact: true })} ${diff < 0 ? 'less' : 'more'} ${when}.`);
    }
  }

  if (view.byCategory.length >= 2) {
    const top = view.byCategory[0];
    out.push(`${categoryName(top.categoryId, state)} is your biggest spend at ${formatMoney(top.amount, { compact: true })}.`);
  }

  const spends = entriesIn(state.entries, bm).filter((e) => spendOf(e) > 0);
  if (spends.length >= 3) {
    const big = spends.reduce((a, b) => (spendOf(b) > spendOf(a) ? b : a));
    out.push(`Biggest purchase: ${big.name}, ${formatMoney(spendOf(big), { compact: true })}.`);
  }

  const days = diffDays(bm.start, lastDay) + 1;
  const spendDays = new Set(spends.filter((e) => e.date <= lastDay).map((e) => e.date)).size;
  if (state.entries.some(isLogged) && days - spendDays >= 3) out.push(`${days - spendDays} days with no spending.`);

  if (view.income > 0 && view.spending > view.income) {
    out.push(`Spending is ahead of income by ${formatMoney(view.spending - view.income, { compact: true })}.`);
  }
  return out.slice(0, 3);
}

/** Income against spending for the last n budget months, oldest first. */
export function incomeVsSpending(state, today, n = 6) {
  return recentBudgetMonths(today, state.settings.monthStartDay, n).map((bm) => ({
    label: budgetMonthShortName(bm),
    start: bm.start,
    ...periodTotals(state.entries, bm),
  }));
}

export const RANGES = [
  { id: '30d', label: '30 days' },
  { id: '6m', label: '6 months' },
  { id: '12m', label: '12 months' },
];

/** Spending over time: daily for 30 days, per budget month for longer ranges. */
export function spendingSeries(state, today, range) {
  if (range === '30d') {
    const byDay = new Map();
    for (const e of state.entries) if (spendOf(e)) byDay.set(e.date, (byDay.get(e.date) || 0) + spendOf(e));
    const points = [];
    for (let i = 29; i >= 0; i--) {
      const d = addDays(today, -i);
      points.push({ key: d, label: formatShort(d, today), amount: byDay.get(d) || 0 });
    }
    return points;
  }
  const n = range === '12m' ? 12 : 6;
  return recentBudgetMonths(today, state.settings.monthStartDay, n).map((bm) => ({
    key: bm.start,
    label: budgetMonthShortName(bm),
    amount: periodTotals(state.entries, bm).spending,
  }));
}

/** Average daily spending in a budget month so far (whole cents, rounded down). */
export function dailyAverage(state, bm, today) {
  const lastDay = inBudgetMonth(bm, today) ? today : bm.end;
  const days = toDayNumber(lastDay) - toDayNumber(bm.start) + 1;
  return days > 0 ? divFloor(spendingBetween(state.entries, bm.start, lastDay), days) : 0;
}

export const currentBudgetMonth = (state, today) => budgetMonthFor(today, state.settings.monthStartDay);
