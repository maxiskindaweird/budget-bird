import { test, expect } from '../helpers.js';

const income = (id, amount, date = '2026-12-01') => ({ id, type: 'in', name: 'Allowance', amount, categoryId: 'allowance', date, note: '', createdAt: 1 });
const spend = (id, amount) => ({ id, type: 'out', name: 'Lunch', amount, categoryId: 'food', date: '2026-12-02', note: '', createdAt: 2 });
const goal = (id, target, deadline = null) => ({ id, name: id === 'g1' ? 'Emergency fund' : 'Headphones', target, deadline });

test('goal money never changes the total balance', async ({ run }) => {
  const r = await run(
    (M, [inc, g]) => {
      let s = M.actions.addEntry(M.state.defaultState(), inc, {});
      s = M.actions.addGoal(s, g);
      const before = M.ledger.totals(s);
      s = M.goals.moveIntoGoal(s, { id: 'm1', goalId: 'g1', amount: 30000, date: '2026-12-01', createdAt: 1 }).state;
      const after = M.ledger.totals(s);
      s = M.goals.moveOutOfGoal(s, { id: 'm2', goalId: 'g1', amount: 10000, date: '2026-12-02', createdAt: 2 }).state;
      return [before, after, M.ledger.totals(s)];
    },
    [income('i1', 100000), goal('g1', 1000000)],
  );
  expect(r).toEqual([
    { total: 100000, reserved: 0, available: 100000 },
    { total: 100000, reserved: 30000, available: 70000 },
    { total: 100000, reserved: 20000, available: 80000 },
  ]);
});

test('moving money is capped by what is available, what the goal needs and what it holds', async ({ run }) => {
  const r = await run(
    (M, [inc, g]) => {
      let s = M.actions.addGoal(M.actions.addEntry(M.state.defaultState(), inc, {}), g);
      const tooMuch = M.goals.moveIntoGoal(s, { id: 'm1', goalId: 'g2', amount: 60000, date: '2026-12-01', createdAt: 1 });
      const max = M.goals.maxIntoGoal(s, 'g2');
      s = M.goals.moveIntoGoal(s, { id: 'm1', goalId: 'g2', amount: 40000, date: '2026-12-01', createdAt: 1 }).state;
      const outTooMuch = M.goals.moveOutOfGoal(s, { id: 'm2', goalId: 'g2', amount: 40001, date: '2026-12-01', createdAt: 1 });
      return [tooMuch.ok, max, M.goals.goalReached(s, s.goals[0]), outTooMuch.ok];
    },
    [income('i1', 50000), goal('g2', 40000)],
  );
  expect(r).toEqual([false, 40000, true, false]);
});

test('monthly suggestion from the deadline', async ({ run }) => {
  const r = await run(
    (M, g) => {
      const s = M.actions.addGoal(M.state.defaultState(), g);
      return [
        M.goals.monthlySuggestion(s, g, '2026-12-11'),
        M.goals.monthlySuggestion(s, g, '2027-04-01'),
        M.goals.monthlySuggestion(s, { ...g, deadline: null }, '2026-12-11'),
      ];
    },
    goal('g2', 100001, '2027-03-31'),
  );
  // 11 Dec, 11 Jan, 11 Feb, 11 Mar: four saves; HK$250.0025 rounds up to HK$251.
  expect(r).toEqual([{ perMonth: 25100, months: 4, remaining: 100001 }, { late: true, remaining: 100001 }, null]);
});

test('automatic saving: the rule needs a goal before it can be switched on', async ({ run }) => {
  const r = await run((M) => {
    const s = M.state.defaultState();
    const noGoal = M.actions.setAutoSave(s, { enabled: true, goalId: null, percent: 10 });
    const s2 = M.actions.addGoal(s, { id: 'g1', name: 'Fund', target: 100000, deadline: null });
    const ok = M.actions.setAutoSave(s2, { enabled: true, goalId: 'g1', percent: 10 });
    return [noGoal.ok, noGoal.reason, ok.ok];
  });
  expect(r).toEqual([false, 'Pick a goal first.', true]);
});

test('automatic saving: percentage, available-money cap and goal cap', async ({ run }) => {
  const r = await run(
    (M, [g1, g2, spend]) => {
      let base = M.actions.addGoal(M.actions.addGoal(M.state.defaultState(), g1), g2);
      const on = (s, goalId, percent) => M.actions.setAutoSave(s, { enabled: true, goalId, percent }).state;
      const inc = (id, amount) => ({ id, type: 'in', name: 'Pay', amount, categoryId: 'pay', date: '2026-12-03', note: '', createdAt: 3 });
      const ids = { moveId: 'auto1', createdAt: 9 };

      // 10% of HK$1,000
      const plain = M.actions.addEntry(on(base, 'g1', 10), inc('i1', 100000), ids);
      // Overspent by HK$950 first: only HK$50 is available after a HK$1,000 income, so 50% is capped at HK$50.
      let broke = M.actions.addEntry(base, spend, {});
      broke = M.actions.addEntry(on(broke, 'g1', 50), inc('i2', 100000), ids);
      // Goal only needs HK$30.
      const nearlyDone = M.actions.addEntry(on(base, 'g2', 50), inc('i3', 100000), ids);
      // Nothing available at all: no move is made.
      let none = M.actions.addEntry(base, { ...spend, amount: 500000 }, {});
      none = M.actions.addEntry(on(none, 'g1', 50), inc('i4', 100000), ids);
      return [plain.goalMoves, broke.goalMoves.map((m) => m.amount), nearlyDone.goalMoves.map((m) => m.amount), none.goalMoves.length, M.ledger.totals(broke)];
    },
    [goal('g1', 1000000), goal('g2', 3000), spend('s1', 95000)],
  );
  expect(r[0]).toEqual([{ id: 'auto1', goalId: 'g1', amount: 10000, date: '2026-12-03', createdAt: 9, entryId: 'i1', percent: 10 }]);
  expect(r[1]).toEqual([5000]);
  expect(r[2]).toEqual([3000]);
  expect(r[3]).toBe(0);
  expect(r[4]).toEqual({ total: 5000, reserved: 5000, available: 0 });
});

test('automatic saving: reload never saves twice; edit and delete update it', async ({ page, run }) => {
  const r = await run(
    (M, g1) => {
      let s = M.actions.addGoal(M.state.defaultState(), g1);
      s = M.actions.setAutoSave(s, { enabled: true, goalId: 'g1', percent: 20 }).state;
      const inc = { id: 'i1', type: 'in', name: 'Pay', amount: 100000, categoryId: 'pay', date: '2026-12-03', note: '', createdAt: 3 };
      s = M.actions.addEntry(s, inc, { moveId: 'a1', createdAt: 4 });
      const first = M.ledger.goalSaved(s, 'g1');

      // Save and reload through the real store; then run the rule again for the same income.
      localStorage.removeItem('budgetbird.state.v1');
      M.store.saveState(localStorage, s);
      let r = M.store.loadState(localStorage).state;
      r = M.goals.applyAutoSave(r, inc, { moveId: 'a2', createdAt: 5 });
      const afterReload = { saved: M.ledger.goalSaved(r, 'g1'), moves: r.goalMoves.length };

      const edited = M.actions.updateEntry(r, { ...inc, amount: 50000 });
      const editedOut = M.actions.updateEntry(r, { ...inc, type: 'out', categoryId: 'food' });
      const deleted = M.actions.deleteEntry(r, 'i1');
      return {
        first,
        afterReload,
        edited: [M.ledger.goalSaved(edited, 'g1'), edited.goalMoves.length, edited.goalMoves[0].id],
        editedToSpending: editedOut.goalMoves.length,
        deleted: [M.ledger.goalSaved(deleted, 'g1'), deleted.goalMoves.length, M.ledger.totals(deleted)],
        valid: M.state.validateState(edited),
      };
    },
    goal('g1', 1000000),
  );
  expect(r).toEqual({
    first: 20000,
    afterReload: { saved: 20000, moves: 1 },
    edited: [10000, 1, 'a1'],
    editedToSpending: 0,
    deleted: [0, 0, { total: 0, reserved: 0, available: 0 }],
    valid: [],
  });
});

test('deleting a goal releases its money and switches off a rule that used it', async ({ run }) => {
  const r = await run(
    (M, [inc, g]) => {
      let s = M.actions.addGoal(M.actions.addEntry(M.state.defaultState(), inc, {}), g);
      s = M.actions.setAutoSave(s, { enabled: true, goalId: 'g1', percent: 10 }).state;
      s = M.goals.moveIntoGoal(s, { id: 'm1', goalId: 'g1', amount: 20000, date: '2026-12-01', createdAt: 1 }).state;
      s = M.actions.deleteGoal(s, 'g1');
      return [M.ledger.totals(s), s.autoSave, M.state.validateState(s)];
    },
    [income('i1', 100000), goal('g1', 1000000)],
  );
  expect(r).toEqual([{ total: 100000, reserved: 0, available: 100000 }, { enabled: false, goalId: null, percent: 10 }, []]);
});
