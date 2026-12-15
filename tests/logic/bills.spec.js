import { test, expect } from '../helpers.js';

const bill = { id: 'b1', name: 'Phone plan', amount: 9800, categoryId: 'phone', start: '2027-01-31', every: { unit: 'month', n: 1 }, skipped: [] };

test('due dates follow month ends: 31 Jan, 28 Feb, 31 Mar', async ({ run }) => {
  const r = await run((M, bill) => [0, 1, 2, 3].map((k) => M.bills.occurrence(bill, k)), bill);
  expect(r).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

test('weekly and yearly bills', async ({ run }) => {
  const r = await run((M) => {
    const w = { start: '2026-12-28', every: { unit: 'week', n: 2 } };
    const y = { start: '2028-02-29', every: { unit: 'year', n: 1 } };
    return [M.bills.occurrence(w, 1), M.bills.occurrence(y, 1), M.bills.occurrence(y, 4)];
  });
  expect(r).toEqual(['2027-01-11', '2029-02-28', '2032-02-29']);
});

test('marks overdue and finds the next open due date', async ({ run }) => {
  const r = await run((M, bill) => {
    const s = M.actions.addBill(M.state.defaultState(), bill);
    return [M.bills.billStatus(s, bill, '2027-01-20'), M.bills.billStatus(s, bill, '2027-03-05')];
  }, bill);
  expect(r).toEqual([
    { due: '2027-01-31', overdue: false, overdueCount: 0 },
    { due: '2027-01-31', overdue: true, overdueCount: 2 },
  ]);
});

test('"Mark as paid" twice logs one payment', async ({ run }) => {
  const r = await run((M, bill) => {
    let s = M.actions.addBill(M.state.defaultState(), bill);
    s = M.bills.markPaid(s, 'b1', '2027-01-31', { id: 'p1', date: '2027-01-30', createdAt: 1 });
    s = M.bills.markPaid(s, 'b1', '2027-01-31', { id: 'p2', date: '2027-01-30', createdAt: 2 });
    const notDue = M.bills.markPaid(s, 'b1', '2027-02-01', { id: 'p3', date: '2027-01-30', createdAt: 3 });
    return {
      payments: s.entries.length,
      amount: s.entries[0].amount,
      next: M.bills.billStatus(s, bill, '2027-02-01').due,
      ignoredWrongDate: notDue.entries.length,
      balance: M.ledger.totals(s).total,
    };
  }, bill);
  expect(r).toEqual({ payments: 1, amount: 9800, next: '2027-02-28', ignoredWrongDate: 1, balance: -9800 });
});

test('skipping a due date moves on without a payment, once', async ({ run }) => {
  const r = await run((M, bill) => {
    let s = M.actions.addBill(M.state.defaultState(), bill);
    s = M.bills.skipDue(s, 'b1', '2027-01-31');
    s = M.bills.skipDue(s, 'b1', '2027-01-31');
    return { skipped: s.bills[0].skipped, next: M.bills.billStatus(s, s.bills[0], '2027-02-01').due, entries: s.entries.length };
  }, bill);
  expect(r).toEqual({ skipped: ['2027-01-31'], next: '2027-02-28', entries: 0 });
});
