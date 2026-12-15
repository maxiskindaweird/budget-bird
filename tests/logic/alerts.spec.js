import { test, expect } from '../helpers.js';

test('levels: 80%, 100% and over, with integer maths', async ({ run }) => {
  const r = await run((M) => [79999, 80000, 99999, 100000, 100001].map((s) => M.alerts.levelFor(s, 100000)));
  expect(r).toEqual([null, '80', '80', '100', 'over']);
});

test('each alert fires once per budget month and disappears when its spending is undone', async ({ run }) => {
  const r = await run((M) => {
    const { addEntry, deleteEntry, setBudget } = M.actions;
    const { alertsToFire, activeAlerts, markAlertsShown } = M.alerts;
    const S = 1;
    const dec = M.budgetMonth.budgetMonthFor('2026-12-11', S);
    const jan = M.budgetMonth.budgetMonthFor('2027-01-11', S);
    const spend = (id, amount, date = '2026-12-05') => ({ id, type: 'out', name: 'Lunch', amount, categoryId: 'food', date, note: '', createdAt: 1 });
    const levels = (list) => list.map((a) => a.level);
    const log = [];

    let s = setBudget(M.state.defaultState(), 'food', 100000);
    s = addEntry(s, spend('a', 80000), {});
    log.push(levels(alertsToFire(s, dec))); // 80 fires
    s = markAlertsShown(s, alertsToFire(s, dec));
    log.push(levels(alertsToFire(s, dec))); // nothing new
    s = addEntry(s, spend('b', 20000), {});
    log.push(levels(alertsToFire(s, dec))); // only 100 fires
    s = markAlertsShown(s, alertsToFire(s, dec));
    s = addEntry(s, spend('c', 1), {});
    log.push(levels(alertsToFire(s, dec))); // over fires
    s = markAlertsShown(s, alertsToFire(s, dec));
    log.push(levels(activeAlerts(s, dec)));
    s = deleteEntry(s, 'c');
    log.push(levels(activeAlerts(s, dec))); // over gone
    s = deleteEntry(s, 'b');
    s = deleteEntry(s, 'a');
    log.push(levels(activeAlerts(s, dec))); // all gone
    s = addEntry(s, spend('d', 90000), {});
    log.push(levels(activeAlerts(s, dec)), levels(alertsToFire(s, dec))); // active again, but already fired this month
    s = addEntry(s, spend('e', 85000, '2027-01-03'), {});
    log.push(levels(alertsToFire(s, jan))); // a new budget month fires again
    return log;
  });
  expect(r).toEqual([['80'], [], ['100'], ['over'], ['80', '100', 'over'], ['80', '100'], [], ['80'], [], ['80']]);
});

test('alerts follow the budget month, not the calendar month', async ({ run }) => {
  const r = await run((M) => {
    let s = M.actions.setBudget(M.state.defaultState(), 'food', 10000);
    s = M.actions.setSettings(s, { monthStartDay: 15 });
    s = M.actions.addEntry(s, { id: 'a', type: 'out', name: 'Lunch', amount: 5000, categoryId: 'food', date: '2026-12-20', note: '', createdAt: 1 }, {});
    s = M.actions.addEntry(s, { id: 'b', type: 'out', name: 'Lunch', amount: 5000, categoryId: 'food', date: '2027-01-10', note: '', createdAt: 2 }, {});
    const bm = M.budgetMonth.budgetMonthFor('2027-01-10', 15);
    return M.alerts.topAlerts(s, bm).map((a) => a.level);
  });
  expect(r).toEqual(['100']);
});
