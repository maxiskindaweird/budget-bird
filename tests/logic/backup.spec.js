import { test, expect } from '../helpers.js';
import { sampleState } from '../fixtures/sample.js';

test('a backup round-trip loses nothing', async ({ run }) => {
  const state = sampleState('2026-12-11');
  const r = await run((M, state) => {
    const text = M.backup.exportBackup(state, 1765400000000);
    const plan = M.backup.planImport(M.state.defaultState(), text);
    return { ok: plan.ok, same: JSON.stringify(plan.state) === JSON.stringify(state), valid: M.state.validateState(state) };
  }, state);
  expect(r).toEqual({ ok: true, same: true, valid: [] });
});

test('import is refused before anything changes', async ({ run }) => {
  const state = sampleState('2026-12-11');
  const r = await run((M, state) => {
    const { exportBackup, planImport } = M.backup;
    const wrap = (s) => JSON.stringify({ app: 'budget-bird', version: 1, exportedAt: 1, state: s });
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const current = clone(state);
    const before = JSON.stringify(current);
    const cases = {};

    cases.notJson = planImport(current, '{oops');
    cases.otherApp = planImport(current, JSON.stringify({ app: 'other', state }));
    let bad = clone(state);
    bad.entries[0].amount = 48.5;
    cases.floatAmount = planImport(current, wrap(bad));
    bad = clone(state);
    bad.entries[0].date = '2026-02-30';
    cases.badDate = planImport(current, wrap(bad));
    bad = clone(state);
    bad.goals = bad.goals.filter((g) => g.id !== 'g2');
    cases.orphanGoalMoney = planImport(current, wrap(bad));
    bad = clone(state);
    bad.version = 2;
    cases.futureVersion = planImport(current, wrap(bad));

    const older = clone(state);
    older.entries = older.entries.slice(0, -3);
    cases.dropsEntries = planImport(current, exportBackup(older, 1));
    const lessMoney = clone(state);
    lessMoney.goalMoves = lessMoney.goalMoves.filter((m) => m.id !== 'm2');
    cases.dropsGoalMoney = planImport(current, exportBackup(lessMoney, 1));
    const noLimits = clone(state);
    noLimits.budgets = [];
    cases.dropsLimits = planImport(current, exportBackup(noLimits, 1));

    const newer = clone(state);
    newer.entries.push({ id: 'new1', type: 'out', name: 'Snack', amount: 1000, categoryId: 'food', date: '2026-12-11', note: '', createdAt: 9e12 });
    cases.superset = planImport(current, exportBackup(newer, 1));

    const out = {};
    for (const [k, v] of Object.entries(cases)) out[k] = v.ok ? 'ok' : v.reason;
    out.untouched = JSON.stringify(current) === before;
    return out;
  }, state);
  expect(r.notJson).toBe('This file isn’t a Budget Bird backup.');
  expect(r.otherApp).toBe('This file isn’t a Budget Bird backup.');
  expect(r.floatAmount).toBe('This backup is damaged, so nothing was changed.');
  expect(r.badDate).toBe('This backup is damaged, so nothing was changed.');
  expect(r.orphanGoalMoney).toBe('This backup is damaged, so nothing was changed.');
  expect(r.futureVersion).toBe('This backup is damaged, so nothing was changed.');
  // A refusal says the way forward too.
  expect(r.dropsEntries).toBe('This backup is missing 3 entries that are on this device. Nothing was changed. To use this backup, reset this device first.');
  expect(r.dropsGoalMoney).toBe('This backup is missing 1 goal move and money in Emergency fund that are on this device. Nothing was changed. To use this backup, reset this device first.');
  expect(r.dropsLimits).toBe('This backup is missing 3 limits that are on this device. Nothing was changed. To use this backup, reset this device first.');
  expect(r.superset).toBe('ok');
  expect(r.untouched).toBe(true);
});

test('before an import: what the backup adds, what goes back to its version, and the settings', async ({ run }) => {
  const state = sampleState('2026-12-11');
  const r = await run((M, state) => {
    const { importChanges, describeChanges, recordCounts, planImport, exportBackup } = M.backup;
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const same = describeChanges(importChanges(state, clone(state)));
    const newer = clone(state);
    newer.entries.push({ id: 'n1', type: 'out', name: 'Snack', amount: 1000, categoryId: 'food', date: '2026-12-11', note: '', createdAt: 9e12 });
    newer.entries.push({ id: 'n2', type: 'out', name: 'Tea', amount: 900, categoryId: 'food', date: '2026-12-11', note: '', createdAt: 9e12 });
    const added = describeChanges(importChanges(state, newer));
    // This phone edited an entry and a limit after the backup was made.
    const edited = clone(state);
    edited.entries[0] = { ...edited.entries[0], amount: edited.entries[0].amount + 100 };
    edited.budgets[0] = { ...edited.budgets[0], limit: edited.budgets[0].limit + 100 };
    edited.settings.theme = 'apple-dark';
    const reverted = describeChanges(importChanges(edited, newer));
    const oneBack = clone(state);
    oneBack.entries[0] = { ...oneBack.entries[0], amount: oneBack.entries[0].amount + 100 };
    const single = describeChanges(importChanges(oneBack, clone(state)));
    const plan = planImport(M.state.defaultState(), exportBackup(state, 1765400000000));
    return { same, added, reverted, single, counts: recordCounts(state), exportedAt: plan.exportedAt, n: state.entries.length };
  }, state);
  expect(r.same).toBe('This device already has everything in this backup.');
  expect(r.added).toBe('It adds 2 entries.');
  expect(r.reverted).toBe('It adds 2 entries. 1 entry and 1 limit edited on this device go back to how the backup has them. Settings change to the backup’s.');
  expect(r.single).toBe('1 entry edited on this device goes back to how the backup has it.');
  expect(r.counts).toEqual({ entries: r.n, goals: 2, bills: 2 });
  expect(r.exportedAt).toBe(1765400000000);
});

test('CSV export defuses formula characters', async ({ run }) => {
  const r = await run((M) => {
    const { defuse, csvCell, toCSV } = M.csv;
    let s = M.state.defaultState({ currency: 'EUR' });
    s = M.actions.addEntry(s, { id: 'a', type: 'out', name: '=HYPERLINK("http://x","click")', amount: 4800, categoryId: 'food', date: '2026-12-01', note: '@SUM(1,2)', createdAt: 1 }, {});
    s = M.actions.addEntry(s, { id: 'b', type: 'in', name: 'Pay, December', amount: 100000, categoryId: 'pay', date: '2026-12-02', note: '-2+3', createdAt: 2 }, {});
    return {
      cells: ['=1+1', '+61', '-5', '@cmd', '\tx', '\rx', 'Lunch', '48.00', ''].map(defuse),
      quoted: csvCell('say "hi", ok'),
      csv: toCSV(s),
    };
  });
  expect(r.cells).toEqual(["'=1+1", "'+61", "'-5", "'@cmd", "'\tx", "'\rx", 'Lunch', '48.00', '']);
  expect(r.quoted).toBe('"say ""hi"", ok"');
  expect(r.csv).toBe(
    'Date,Type,Name,Category,Amount (EUR),Note\r\n' +
      `2026-12-01,Spending,"'=HYPERLINK(""http://x"",""click"")",Food,48.00,"'@SUM(1,2)"\r\n` +
      `2026-12-02,Income,"Pay, December",Pay,1000.00,'-2+3\r\n`,
  );
});
