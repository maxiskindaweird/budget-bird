// Recurring bills. Due dates are worked out from the start date and frequency;
// a payment is an ordinary spending entry carrying billId + dueDate.
import { addDays, addMonths } from './dates.js';

export const FREQUENCIES = [
  { id: 'week-1', unit: 'week', n: 1, label: 'Every week' },
  { id: 'week-2', unit: 'week', n: 2, label: 'Every 2 weeks' },
  { id: 'month-1', unit: 'month', n: 1, label: 'Every month' },
  { id: 'month-3', unit: 'month', n: 3, label: 'Every 3 months' },
  { id: 'year-1', unit: 'year', n: 1, label: 'Every year' },
];

const MAX_STEPS = 5000;

export function frequencyLabel(every) {
  return FREQUENCIES.find((f) => f.unit === every.unit && f.n === every.n)?.label ?? 'Repeats';
}

/** The k-th due date (k = 0 is the start date). Monthly dates clamp to the month end. */
export function occurrence(bill, k) {
  const { unit, n } = bill.every;
  if (unit === 'week') return addDays(bill.start, 7 * n * k);
  if (unit === 'month') return addMonths(bill.start, n * k);
  return addMonths(bill.start, 12 * n * k);
}

export function isOccurrence(bill, date) {
  for (let k = 0; k < MAX_STEPS; k++) {
    const d = occurrence(bill, k);
    if (d === date) return true;
    if (d > date) return false;
  }
  return false;
}

export function paidDueDates(state, billId) {
  return new Set(state.entries.filter((e) => e.billId === billId).map((e) => e.dueDate));
}

/** Earliest due date that is neither paid nor skipped, and whether it's overdue. */
export function billStatus(state, bill, today) {
  const paid = paidDueDates(state, bill.id);
  const skipped = new Set(bill.skipped);
  let k = 0;
  let due = occurrence(bill, 0);
  for (; k < MAX_STEPS; k++) {
    due = occurrence(bill, k);
    if (!paid.has(due) && !skipped.has(due)) break;
  }
  let overdueCount = 0;
  if (due < today) {
    for (let j = k; j < MAX_STEPS; j++) {
      const d = occurrence(bill, j);
      if (d >= today) break;
      if (!paid.has(d) && !skipped.has(d)) overdueCount++;
    }
  }
  return { due, overdue: due < today, overdueCount };
}

/** Bills in the order they need attention: overdue first, then by next due date. */
export function billsByDue(state, today) {
  return state.bills
    .map((bill) => ({ bill, ...billStatus(state, bill, today) }))
    .sort((a, b) => (a.due === b.due ? a.bill.name.localeCompare(b.bill.name) : a.due < b.due ? -1 : 1));
}

/** Log one payment for a due date. Paying the same due date again changes nothing. */
export function markPaid(state, billId, dueDate, { id, date, createdAt }) {
  const bill = state.bills.find((b) => b.id === billId);
  if (!bill) return state;
  if (paidDueDates(state, billId).has(dueDate)) return state;
  if (!isOccurrence(bill, dueDate)) return state;
  const entry = {
    id,
    type: 'out',
    name: bill.name,
    amount: bill.amount,
    categoryId: bill.categoryId,
    date,
    note: '',
    createdAt,
    billId,
    dueDate,
  };
  return { ...state, entries: [...state.entries, entry] };
}

export function skipDue(state, billId, dueDate) {
  return {
    ...state,
    bills: state.bills.map((b) =>
      b.id === billId && !b.skipped.includes(dueDate) && isOccurrence(b, dueDate) ? { ...b, skipped: [...b.skipped, dueDate] } : b,
    ),
  };
}
