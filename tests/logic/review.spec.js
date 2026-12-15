// The monthly review's numbers, slices, outcome, messages and when it opens (MONTHLY-REVIEW.md §1, §2, §5, §6).
import { test, expect } from '../helpers.js';

/** November 2026 (budget months start on the 1st), seen from 11 Dec 2026. */
const build = (M, { entries = [], budgets = [], extra = {} } = {}) => {
  let n = 0;
  const e = (amount, categoryId, more = {}) => ({ id: `e${++n}`, type: 'out', name: 'x', amount, categoryId, date: '2026-11-10', note: '', createdAt: n, ...more });
  return { ...M.state.defaultState(), budgets, entries: entries.map((x) => e(...x)), ...extra };
};

test('totals: only spending that is yours counts, to the cent', async ({ run }) => {
  const r = await run((M) => {
    const s = {
      ...M.state.defaultState(),
      owed: [
        { id: 'o1', dir: 'in', person: 'Amy', amount: 3000, date: '2026-11-03', createdAt: 1, entryId: 'split' },
        { id: 'o2', dir: 'out', person: 'Ben', amount: 5000, categoryId: 'fun', date: '2026-11-01', createdAt: 1 },
      ],
      goals: [{ id: 'g1', name: 'Trip', target: 100000, deadline: null }],
      goalMoves: [{ id: 'm1', goalId: 'g1', amount: 40000, date: '2026-11-05', createdAt: 1 }],
      entries: [
        { id: 'a', type: 'out', name: 'Lunch', amount: 4850, categoryId: 'food', date: '2026-11-02', note: '', createdAt: 1 },
        { id: 'split', type: 'out', name: 'Dinner', amount: 6000, share: 3000, categoryId: 'food', date: '2026-11-03', note: '', createdAt: 2 },
        { id: 'bill', type: 'out', name: 'Phone plan', amount: 9800, categoryId: 'phone', billId: 'b1', dueDate: '2026-11-15', date: '2026-11-15', note: '', createdAt: 3 },
        { id: 'fix', type: 'out', name: 'Balance fix', amount: 777, categoryId: 'adjust', date: '2026-11-20', note: '', createdAt: 4 },
        { id: 'repay', type: 'out', name: 'Paid Ben back', amount: 5000, categoryId: 'fun', owedId: 'o2', date: '2026-11-21', note: '', createdAt: 5 },
        { id: 'back', type: 'in', name: 'Amy paid back', amount: 3000, categoryId: 'owed', owedId: 'o1', date: '2026-11-22', note: '', createdAt: 6 },
        { id: 'pay', type: 'in', name: 'Pay', amount: 300000, categoryId: 'pay', date: '2026-11-01', note: '', createdAt: 7 },
        { id: 'dec', type: 'out', name: 'Later', amount: 1111, categoryId: 'food', date: '2026-12-01', note: '', createdAt: 8 },
      ],
    };
    const bm = M.review.lastMonth(s, '2026-12-11');
    const v = M.review.monthReview(s, bm);
    return { valid: M.state.validateState(s), bm, total: v.total, count: v.count, slices: v.slices.map((x) => [x.name, x.amount]) };
  });
  expect(r.valid).toEqual([]);
  expect(r.bm).toMatchObject({ start: '2026-11-01', end: '2026-11-30' });
  // Food 48.50 + your 30.00 of the split; the paid bill under Phone. No fix, repayment, goal money or income.
  expect(r.slices).toEqual([['Phone', 9800], ['Food', 7850]]);
  expect(r.total).toBe(17650);
  expect(r.count).toBe(3);
});

test('slices: the top 5, then Other; under 3% joins Other; a category called Other joins it too; angles add up to 360°', async ({ run }) => {
  const r = await run(
    (M, build) => {
      const b = (0, eval)(`(${build})`);
      const many = b(M, {
        entries: [[40000, 'food'], [20000, 'transport'], [12000, 'shopping'], [9000, 'fun'], [8000, 'school'], [6000, 'phone'], [5000, 'other']],
      });
      const small = b(M, { entries: [[90000, 'food'], [7500, 'transport'], [2500, 'fun']] }); // fun is 2.5%
      const bm = M.review.lastMonth(many, '2026-12-11');
      const pick = (v) => ({
        slices: v.slices.map((x) => [x.name, x.amount, x.color, x.other]),
        sweep: v.slices.reduce((t, x) => t + x.sweep, 0),
        starts: v.slices.map((x) => Math.round(x.start * 1000) / 1000),
        biggest: v.biggest,
      });
      return { many: pick(M.review.monthReview(many, bm)), small: pick(M.review.monthReview(small, bm)) };
    },
    build.toString(),
  );
  expect(r.many.slices).toEqual([
    ['Food', 40000, 0, false],
    ['Transport', 20000, 1, false],
    ['Shopping', 12000, 2, false],
    ['Fun', 9000, 3, false],
    ['School', 8000, 4, false],
    ['Other', 11000, 5, true], // Phone, and your own Other
  ]);
  expect(r.many.sweep).toBe(360);
  expect(r.many.starts[0]).toBe(0);
  expect(r.many.biggest).toEqual({ name: 'Food', percent: 40 });
  expect(r.small.slices).toEqual([
    ['Food', 90000, 0, false],
    ['Transport', 7500, 1, false],
    ['Other', 2500, 5, true],
  ]);
  expect(r.small.sweep).toBe(360);
});

test('overspent: only categories with a limit they ended over, and the message names exactly those', async ({ run }) => {
  const r = await run(
    (M, build) => {
      const b = (0, eval)(`(${build})`);
      const s = b(M, {
        entries: [[65300, 'food'], [41000, 'transport'], [9000, 'fun'], [50000, 'shopping']],
        budgets: [{ categoryId: 'food', limit: 60000 }, { categoryId: 'transport', limit: 40000 }, { categoryId: 'fun', limit: 9000 }],
      });
      const bm = M.review.lastMonth(s, '2026-12-11');
      const v = M.review.monthReview(s, bm);
      const held = M.review.monthReview({ ...s, budgets: [{ categoryId: 'fun', limit: 9000 }] }, bm);
      return {
        over: v.overspent.map((c) => [c.name, c.over]),
        outcome: v.outcome,
        message: M.review.reviewMessage(v),
        heldOutcome: held.outcome,
        heldMessage: M.review.reviewMessage(held),
        lines: [0, 1, 2].map((i) => M.review.MESSAGES.over[i]('Food', true)),
      };
    },
    build.toString(),
  );
  // Fun ended exactly at its limit (not over); Shopping has no limit.
  expect(r.over).toEqual([['Food', 5300], ['Transport', 1000]]);
  expect(r.outcome).toBe('over');
  expect(r.message).toContain('Food and Transport');
  expect(r.message).not.toMatch(/Fun|Shopping/);
  expect(r.heldOutcome).toBe('held');
  expect(['Every category stayed under its limit. Nice work.', 'Nothing went over this month. I’m proud of you.', 'All limits held. Same again next month?']).toContain(r.heldMessage);
  expect(r.lines).toEqual(['Food went over this month.', 'We went over on Food. Want to look at that limit?', 'Food ran past its limit. Next month’s a fresh start.']);
});

test('messages: never the same line as the month before, every line in use, and the same line when a review opens again', async ({ run }) => {
  const r = await run((M) => {
    const months = [];
    let bm = M.budgetMonth.budgetMonthFor('2024-01-10', 1);
    for (let i = 0; i < 48; i++) {
      months.push(M.review.messageIndex(bm));
      bm = M.budgetMonth.shiftBudgetMonth(bm, 1);
    }
    const again = M.review.messageIndex(M.budgetMonth.budgetMonthFor('2026-11-10', 1));
    const twice = M.review.messageIndex(M.budgetMonth.budgetMonthFor('2026-11-20', 1));
    return { months, again, twice, join: [[], ['Fun'], ['Fun', 'Transport'], ['Fun', 'Transport', 'Food']].map(M.review.joinNames) };
  });
  for (let i = 1; i < r.months.length; i++) expect(r.months[i]).not.toBe(r.months[i - 1]);
  expect(new Set(r.months)).toEqual(new Set([0, 1, 2]));
  expect(r.again).toBe(r.twice);
  expect(r.join).toEqual(['', 'Fun', 'Fun and Transport', 'Fun, Transport and Food']);
});

test('when it opens: once after a month ends, not again once shown, and only with 5 or more spending entries', async ({ run }) => {
  const r = await run(
    (M, build) => {
      const b = (0, eval)(`(${build})`);
      const five = b(M, { entries: [[100, 'food'], [100, 'food'], [100, 'fun'], [100, 'fun'], [100, 'shopping']] });
      const four = b(M, { entries: [[100, 'food'], [100, 'food'], [100, 'fun'], [100, 'fun'], [100, 'adjust']] });
      const due = M.review.reviewDue(five, '2026-12-11');
      const shown = M.review.markReviewed(five, due);
      return {
        due,
        afterShown: M.review.reviewDue(shown, '2026-12-11'),
        nextMonth: M.review.reviewDue(shown, '2027-01-02'),
        four: M.review.reviewDue(four, '2026-12-11'),
        valid: M.state.validateState(shown),
        startDay15: M.review.reviewDue({ ...five, settings: { ...five.settings, monthStartDay: 15 } }, '2026-12-11'),
      };
    },
    build.toString(),
  );
  expect(r.due).toMatchObject({ start: '2026-11-01', end: '2026-11-30' });
  expect(r.afterShown).toBeNull();
  expect(r.nextMonth).toBeNull(); // December had no spending
  expect(r.four).toBeNull(); // a balance fix isn't a spending entry
  expect(r.valid).toEqual([]);
  // With months starting on the 15th, the month that just ended is 15 Oct to 14 Nov: the 10 Nov entries are in it.
  expect(r.startDay15).toMatchObject({ start: '2026-10-15', end: '2026-11-14' });
});

test('past reviews: every ended month with spending, newest first, named by month (with the year when not this one)', async ({ run }) => {
  const r = await run(
    (M, build) => {
      const b = (0, eval)(`(${build})`);
      const s = b(M, { entries: [[342000, 'food', { date: '2026-11-04' }], [12345, 'fun', { date: '2025-12-31' }], [999, 'fun', { date: '2026-12-05' }]] });
      return M.review.reviewMonths(s, '2026-12-11').map((m) => [m.title, m.total, m.bm.start]);
    },
    build.toString(),
  );
  expect(r).toEqual([
    ['November', 342000, '2026-11-01'],
    ['December 2025', 12345, '2025-12-01'],
  ]);
});
