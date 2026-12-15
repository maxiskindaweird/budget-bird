import { test, expect } from '../helpers.js';
import { sampleState } from '../fixtures/sample.js';

// [startDay, year, period containing 10 Feb, the next period]
const FEB = [
  [1, 2027, ['2027-02-01', '2027-02-28'], ['2027-03-01', '2027-03-31']],
  [1, 2028, ['2028-02-01', '2028-02-29'], ['2028-03-01', '2028-03-31']],
  [15, 2027, ['2027-01-15', '2027-02-14'], ['2027-02-15', '2027-03-14']],
  [15, 2028, ['2028-01-15', '2028-02-14'], ['2028-02-15', '2028-03-14']],
  [28, 2027, ['2027-01-28', '2027-02-27'], ['2027-02-28', '2027-03-27']],
  [28, 2028, ['2028-01-28', '2028-02-27'], ['2028-02-28', '2028-03-27']],
  [29, 2027, ['2027-01-29', '2027-02-27'], ['2027-02-28', '2027-03-28']],
  [29, 2028, ['2028-01-29', '2028-02-28'], ['2028-02-29', '2028-03-28']],
  [30, 2027, ['2027-01-30', '2027-02-27'], ['2027-02-28', '2027-03-29']],
  [30, 2028, ['2028-01-30', '2028-02-28'], ['2028-02-29', '2028-03-29']],
  [31, 2027, ['2027-01-31', '2027-02-27'], ['2027-02-28', '2027-03-30']],
  [31, 2028, ['2028-01-31', '2028-02-28'], ['2028-02-29', '2028-03-30']],
];

for (const [S, Y, now, next] of FEB) {
  test(`start day ${S}, February ${Y} (${Y === 2028 ? 'leap' : 'normal'} year)`, async ({ run }) => {
    const r = await run(
      (M, [S, Y]) => {
        const bm = M.budgetMonth.budgetMonthFor(`${Y}-02-10`, S);
        const nx = M.budgetMonth.shiftBudgetMonth(bm, 1);
        return [[bm.start, bm.end], [nx.start, nx.end]];
      },
      [S, Y],
    );
    expect(r).toEqual([now, next]);
  });
}

for (const S of [1, 15, 28, 29, 30, 31]) {
  for (const Y of [2027, 2028]) {
    test(`start day ${S}: every day of ${Y} sits in exactly one contiguous budget month`, async ({ run }) => {
      const r = await run(
        (M, [S, Y]) => {
          const { budgetMonthFor, shiftBudgetMonth } = M.budgetMonth;
          const { addDays, parseISO, daysInMonth } = M.dates;
          let bm = budgetMonthFor(`${Y}-01-01`, S);
          let periods = 0;
          while (bm.start <= `${Y}-12-31`) {
            const nx = shiftBudgetMonth(bm, 1);
            if (addDays(bm.end, 1) !== nx.start) return `gap after ${bm.end}`;
            const p = parseISO(bm.start);
            if (p.d !== Math.min(S, daysInMonth(p.y, p.m))) return `bad start ${bm.start}`;
            for (let d = bm.start; d <= bm.end; d = addDays(d, 1)) {
              const own = budgetMonthFor(d, S);
              if (own.start !== bm.start || own.end !== bm.end) return `day ${d} misplaced`;
            }
            bm = nx;
            periods++;
          }
          return periods;
        },
        [S, Y],
      );
      expect(typeof r).toBe('number');
      expect(r).toBeGreaterThanOrEqual(12);
    });
  }
}

test('labels show the budget month once, e.g. "15 Dec to 14 Jan"', async ({ run }) => {
  const r = await run((M) => {
    const { budgetMonthFor, budgetMonthLabel, daysLeft } = M.budgetMonth;
    return [
      budgetMonthLabel(budgetMonthFor('2026-12-20', 15)),
      budgetMonthLabel(budgetMonthFor('2026-12-11', 1)),
      budgetMonthLabel(budgetMonthFor('2027-02-28', 31)),
      daysLeft(budgetMonthFor('2026-12-11', 1), '2026-12-11'),
    ];
  });
  expect(r).toEqual(['15 Dec to 14 Jan', '1 to 31 Dec', '28 Feb to 30 Mar', 21]);
});

test('changing the start day and changing it back gives identical figures', async ({ run }) => {
  const state = sampleState('2026-12-11');
  const r = await run((M, state) => {
    const today = '2026-12-11';
    const figures = (s) => {
      const bm = M.insights.currentBudgetMonth(s, today);
      return JSON.stringify({
        bm,
        totals: M.ledger.totals(s),
        month: M.insights.monthView(s, bm),
        notice: M.insights.worthNoticing(s, bm, today),
        alerts: M.alerts.activeAlerts(s, bm),
        trends: M.insights.incomeVsSpending(s, today, 6),
        series: M.insights.spendingSeries(s, today, '12m'),
        milestones: M.habits.milestones(s, today),
        limits: M.habits.withinLimitsStreak(s, today),
        attention: M.suggest.needsAttention(s, today),
        nudge: M.suggest.goalNudge(s, today),
      });
    };
    const records = (s) => JSON.stringify({ ...s, settings: undefined });
    const a = figures(state);
    const s15 = M.actions.setSettings(state, { monthStartDay: 15 });
    const b = figures(s15);
    const s31 = M.actions.setSettings(s15, { monthStartDay: 31 });
    const back = M.actions.setSettings(s31, { monthStartDay: 1 });
    return { same: figures(back) === a, changed: b !== a, recordsUntouched: records(back) === records(state) && records(s15) === records(state) };
  }, state);
  expect(r).toEqual({ same: true, changed: true, recordsUntouched: true });
});
