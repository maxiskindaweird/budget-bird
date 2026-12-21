// FEATURES-2.md logic: money owed, the This month meter, categories, search, fixing the
// balance, the backup reminder, the badge count and the Face ID signature check (§12).
import { test, expect } from '../helpers.js';

/* ---------- Money owed (§6) ---------- */

test('owed: a split spend takes the full amount from Total but counts only your share', async ({ run }) => {
  const r = await run((M) => {
    const { planSplit, addSplitSpend, owedSummary } = M.owed;
    const base = M.state.defaultState();
    const today = '2026-12-11';
    const bm = M.budgetMonth.budgetMonthFor(today, 1);
    // Dim sum for 4: HK$300.
    const split = planSplit(30000, { people: 4 });
    const entry = { id: 'e1', type: 'out', name: 'Dim sum', amount: 30000, categoryId: 'food', date: today, note: '', createdAt: 1 };
    const withMoney = { ...base, entries: [{ id: 'i1', type: 'in', name: 'Pay', amount: 100000, categoryId: 'pay', date: today, note: '', createdAt: 0 }] };
    const s = addSplitSpend(withMoney, entry, split, { owedIds: ['o1'], createdAt: 2 });
    return {
      split,
      totals: M.ledger.totals(s),
      spent: M.ledger.spentByCategory(s.entries, bm),
      period: M.ledger.periodTotals(s.entries, bm),
      summary: owedSummary(s),
      valid: M.state.validateState(s),
      // Odd cents: HK$100.01 between 3 → 33.33 each for two people, 33.35 for you.
      odd: planSplit(10001, { people: 3 }),
      named: planSplit(9600, { names: ['Amy', 'Ben'] }),
      namedOdd: planSplit(10000, { names: ['Amy', 'Ben', 'Cat'] }),
      typed: planSplit(30000, { share: 12000, names: ['Amy'] }),
      tooMany: planSplit(30000, { people: 11 }),
      tooFew: planSplit(30000, { people: 1 }),
      shareTooBig: planSplit(30000, { share: 30000 }),
    };
  });
  expect(r.split).toEqual({ ok: true, share: 7500, people: 4, owed: [{ person: '', amount: 22500 }] });
  expect(r.totals.total).toBe(100000 - 30000);
  expect(r.totals.available).toBe(70000);
  expect(r.spent).toEqual({ food: 7500 });
  expect(r.period).toEqual({ income: 100000, spending: 7500, net: 92500 });
  expect(r.summary.toYouTotal).toBe(22500);
  expect(r.summary.youOweTotal).toBe(0);
  expect(r.valid).toEqual([]);
  expect(r.odd).toEqual({ ok: true, share: 3335, people: 3, owed: [{ person: '', amount: 6666 }] });
  expect(r.named).toEqual({ ok: true, share: 3200, people: 3, owed: [{ person: 'Amy', amount: 3200 }, { person: 'Ben', amount: 3200 }] });
  // HK$100 for 4: you 25.00, and 75.00 shared by three names.
  expect(r.namedOdd.share).toBe(2500);
  expect(r.namedOdd.owed.map((o) => o.amount)).toEqual([2500, 2500, 2500]);
  expect(r.typed).toEqual({ ok: true, share: 12000, people: 2, owed: [{ person: 'Amy', amount: 18000 }] });
  expect(r.tooMany.ok).toBe(false);
  expect(r.tooFew.ok).toBe(false);
  expect(r.shareTooBig.ok).toBe(false);
});

test('owed: a part repayment leaves the rest owed, raises Total, and is never income', async ({ run }) => {
  const r = await run((M) => {
    const { planSplit, addSplitSpend, payOwed, owedRemaining, owedSummary } = M.owed;
    const today = '2026-12-11';
    const bm = M.budgetMonth.budgetMonthFor(today, 1);
    const entry = { id: 'e1', type: 'out', name: 'Dim sum', amount: 30000, categoryId: 'food', date: today, note: '', createdAt: 1 };
    let s = addSplitSpend(M.state.defaultState(), entry, planSplit(30000, { people: 4 }), { owedIds: ['o1'], createdAt: 2 });
    const before = M.ledger.totals(s).total;
    const part = payOwed(s, 'o1', 10000, { id: 'r1', date: today, createdAt: 3 });
    s = part.state;
    const afterPart = { total: M.ledger.totals(s).total, left: owedRemaining(s, s.owed[0]), period: M.ledger.periodTotals(s.entries, bm) };
    const tooMuch = payOwed(s, 'o1', 12501, { id: 'r2', date: today, createdAt: 4 });
    const rest = payOwed(s, 'o1', 12500, { id: 'r2', date: today, createdAt: 4 });
    return {
      before,
      entry: part.entry,
      afterPart,
      tooMuch,
      done: owedSummary(rest.state),
      total: M.ledger.totals(rest.state).total,
      valid: M.state.validateState(rest.state),
      insights: M.insights.monthView(rest.state, bm).income,
    };
  });
  expect(r.before).toBe(-30000);
  expect(r.entry).toMatchObject({ type: 'in', amount: 10000, categoryId: 'owed', owedId: 'o1' });
  expect(r.afterPart).toEqual({ total: -20000, left: 12500, period: { income: 0, spending: 7500, net: -7500 } });
  expect(r.tooMuch.ok).toBe(false);
  expect(r.done.toYou).toEqual([]);
  expect(r.total).toBe(-7500);
  expect(r.valid).toEqual([]);
  expect(r.insights).toBe(0);
});

test('owed: what you owe is outside both balances until you pay it, then it is spending', async ({ run }) => {
  const r = await run((M) => {
    const { addOwe, payOwed, owedSummary } = M.owed;
    const today = '2026-12-11';
    const bm = M.budgetMonth.budgetMonthFor(today, 1);
    const base = { ...M.state.defaultState(), entries: [{ id: 'i1', type: 'in', name: 'Pay', amount: 50000, categoryId: 'pay', date: today, note: '', createdAt: 0 }] };
    const owe = addOwe(base, { id: 'o1', person: 'Mum', amount: 4520, categoryId: 'food', date: today, createdAt: 1 });
    const paid = payOwed(owe.state, 'o1', 4520, { id: 'p1', date: today, createdAt: 2 });
    return {
      owingTotals: M.ledger.totals(owe.state),
      owing: owedSummary(owe.state).youOweTotal,
      paidTotals: M.ledger.totals(paid.state),
      spent: M.ledger.spentByCategory(paid.state.entries, bm),
      entry: paid.entry,
      // Paying what you owe never asks the bird first.
      check: M.overspend.overCheck({ ...paid.state, budgets: [{ categoryId: 'food', limit: 100 }] }, bm, paid.entry),
      noName: addOwe(base, { id: 'o2', person: ' ', amount: 100, categoryId: 'food', date: today, createdAt: 1 }).ok,
      valid: M.state.validateState(paid.state),
    };
  });
  expect(r.owingTotals).toEqual({ total: 50000, reserved: 0, available: 50000 });
  expect(r.owing).toBe(4520);
  expect(r.paidTotals.total).toBe(50000 - 4520);
  expect(r.spent).toEqual({ food: 4520 });
  expect(r.entry).toMatchObject({ type: 'out', name: 'Paid Mum', categoryId: 'food', owedId: 'o1' });
  expect(r.check).toBeNull();
  expect(r.noName).toBe(false);
  expect(r.valid).toEqual([]);
});

test('owed: deleting a split spend takes its owed items and repayments, and Undo puts back exactly', async ({ run }) => {
  const r = await run((M) => {
    const { planSplit, addSplitSpend, payOwed, deleteOwed, restoreOwed } = M.owed;
    const today = '2026-12-11';
    const entry = { id: 'e1', type: 'out', name: 'Dim sum', amount: 30000, categoryId: 'food', date: today, note: '', createdAt: 1 };
    let s = addSplitSpend(M.state.defaultState(), entry, planSplit(30000, { names: ['Amy', 'Ben', 'Cat'] }), { owedIds: ['o1', 'o2', 'o3'], createdAt: 2 });
    s = payOwed(s, 'o1', 7500, { id: 'r1', date: today, createdAt: 3 }).state;
    const taken = M.actions.takeEntry(s, 'e1');
    const back = M.actions.putBackEntry(taken.state, taken.removed);
    // Deleting one person's item: you covered their part, so your share grows by it.
    const one = deleteOwed(s, 'o2');
    return {
      gone: { entries: taken.state.entries.length, owed: taken.state.owed.length, valid: M.state.validateState(taken.state) },
      same: JSON.stringify([...back.entries].sort((a, b) => a.id.localeCompare(b.id))) === JSON.stringify([...s.entries].sort((a, b) => a.id.localeCompare(b.id))) && back.owed.length === 3,
      share: one.state.entries.find((e) => e.id === 'e1').share,
      oneValid: M.state.validateState(one.state),
      undo: JSON.stringify(restoreOwed(one.state, one.removed).entries.find((e) => e.id === 'e1')) === JSON.stringify(s.entries.find((e) => e.id === 'e1')),
    };
  });
  expect(r.gone).toEqual({ entries: 0, owed: 0, valid: [] });
  expect(r.same).toBe(true);
  expect(r.share).toBe(15000);
  expect(r.oneValid).toEqual([]);
  expect(r.undo).toBe(true);
});

test('owed: a backup round-trips owed items, splits, repayments and categories', async ({ run }) => {
  const r = await run((M) => {
    const { planSplit, addSplitSpend, payOwed, addOwe } = M.owed;
    const today = '2026-12-11';
    const entry = { id: 'e1', type: 'out', name: 'Dim sum', amount: 30000, categoryId: 'food', date: today, note: '', createdAt: 1 };
    let s = addSplitSpend(M.state.defaultState(), entry, planSplit(30000, { people: 4 }), { owedIds: ['o1'], createdAt: 2 });
    s = payOwed(s, 'o1', 5000, { id: 'r1', date: today, createdAt: 3 }).state;
    s = addOwe(s, { id: 'o2', person: 'Mum', amount: 4520, categoryId: 'food', date: today, createdAt: 4 }).state;
    s = M.actions.addCategory(s, { id: 'c1', type: 'out', name: 'Gym' }).state;
    const text = M.backup.exportBackup(s, 5);
    const plan = M.backup.planImport(M.state.defaultState(), text);
    // A device with owed items refuses a backup that lacks them.
    const old = M.backup.planImport(s, M.backup.exportBackup(M.state.defaultState(), 1));
    return { ok: plan.ok, same: JSON.stringify(plan.state) === JSON.stringify(s), lost: old.lost };
  });
  expect(r.ok).toBe(true);
  expect(r.same).toBe(true);
  expect(r.lost).toEqual(['2 entries', '2 owed items', '1 category']);
});

test('owed: validation refuses a repayment to a missing item or a share as big as the spend', async ({ run }) => {
  const r = await run((M) => {
    const base = M.state.defaultState();
    const spend = { id: 'e1', type: 'out', name: 'x', amount: 1000, categoryId: 'food', date: '2026-12-11', note: '', createdAt: 1 };
    return {
      orphan: M.state.validateState({ ...base, entries: [{ ...spend, type: 'in', categoryId: 'owed', owedId: 'nope' }] }).length > 0,
      bigShare: M.state.validateState({ ...base, entries: [{ ...spend, share: 1000 }] }).length > 0,
      okShare: M.state.validateState({ ...base, entries: [{ ...spend, share: 0 }] }),
      // A save from before FEATURES-2 (no categories, no owed, no new settings) is still fine.
      old: M.state.validateState({ ...base, settings: { theme: 'budget-bird', sound: true, monthStartDay: 1 }, ui: { alertsShown: [], dismissed: [], bannerDone: true, lastBackupAt: null } }),
    };
  });
  expect(r.orphan).toBe(true);
  expect(r.bigShare).toBe(true);
  expect(r.okShare).toEqual([]);
  expect(r.old).toEqual([]);
});

test('hidden amounts: a save may remember them hidden or shown, as true or false only', async ({ run }) => {
  const r = await run((M) => {
    const base = M.state.defaultState();
    const withUi = (v) => M.state.validateState({ ...base, ui: { ...base.ui, amountsHidden: v } });
    return { hidden: withUi(true), shown: withUi(false), unset: withUi(undefined), bad: withUi('yes') };
  });
  expect(r.hidden).toEqual([]);
  expect(r.shown).toEqual([]);
  expect(r.unset).toEqual([]);
  expect(r.bad).toContain('ui');
});

/* ---------- The This month meter (§7) ---------- */

test('meter: percent used, days left and whole units a day, on the phone’s own clock', async ({ run }) => {
  const r = await run((M) => {
    const { monthMeter } = M.meter;
    // Local time, wherever the test machine is.
    const at = (date, hh = 10, mm = 0) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), hh, mm).getTime();
    const spend = (amount, date, extra = {}) => ({ id: `e${date}${amount}`, type: 'out', name: 'x', amount, categoryId: 'food', date, note: '', createdAt: 1, ...extra });
    const make = (startDay, entries, budgets = [{ categoryId: 'food', limit: 120000 }, { categoryId: 'transport', limit: 40000 }, { categoryId: 'fun', limit: 30000 }]) => ({
      ...M.state.defaultState(),
      settings: { ...M.state.defaultState().settings, monthStartDay: startDay },
      budgets,
      entries,
    });
    const pick = (m) => m && { percent: m.percent, days: m.days, perDay: m.perDay, over: m.over, resets: m.resets, start: m.bm.start, end: m.bm.end };
    const dec = [spend(84220, '2026-12-05')];
    return {
      day1: pick(monthMeter(make(1, dec), at('2026-12-11'))),
      day15: pick(monthMeter(make(15, dec), at('2026-12-11'))),
      day31: pick(monthMeter(make(31, dec), at('2026-12-11'))),
      lastDayMorning: pick(monthMeter(make(1, dec), at('2026-12-31'))),
      lastDayEvening: pick(monthMeter(make(1, dec), at('2026-12-31', 19))),
      lastMinute: pick(monthMeter(make(1, dec), at('2026-12-31', 23, 59))),
      // Local midnight on 1 January starts the new month, whatever UTC says.
      midnight: pick(monthMeter(make(1, dec), at('2027-01-01', 0, 0))),
      beforeMidnight: pick(monthMeter(make(1, dec), at('2026-12-31', 23, 59))),
      over: pick(monthMeter(make(1, [spend(200000, '2026-12-05')]), at('2026-12-11'))),
      exactly: pick(monthMeter(make(1, [spend(190000, '2026-12-05')]), at('2026-12-11'))),
      noLimits: monthMeter(make(1, dec, []), at('2026-12-11')),
      // A balance fix, an opening balance and someone else's part of a split never count.
      excluded: pick(monthMeter(make(1, [...dec, spend(5000, '2026-12-06', { categoryId: 'adjust' }), spend(40000, '2026-12-07', { share: 0 })]), at('2026-12-11'))),
      // Spending in a category with no limit doesn't count: the meter agrees with the limit rows.
      unlimited: pick(monthMeter(make(1, [...dec, spend(200000, '2026-12-06', { categoryId: 'shopping' })]), at('2026-12-11'))),
    };
  });
  // HK$1,900 of limits, HK$842.20 spent: 44% used; HK$1,057.80 over 21 days = HK$50.37 → HK$50.
  expect(r.day1).toEqual({ percent: 44, days: 21, perDay: 5000, over: 0, resets: 'Resets in 21 days', start: '2026-12-01', end: '2026-12-31' });
  expect(r.day15).toEqual({ percent: 44, days: 4, perDay: 26400, over: 0, resets: 'Resets in 4 days', start: '2026-11-15', end: '2026-12-14' });
  expect(r.day31).toMatchObject({ days: 20, start: '2026-11-30', end: '2026-12-30', perDay: 5200 });
  expect(r.lastDayMorning).toMatchObject({ days: 1, resets: 'Resets tomorrow', perDay: 105700 });
  expect(r.lastDayEvening.resets).toBe('Resets in 5 hr');
  expect(r.lastMinute.resets).toBe('Resets in 1 hr');
  expect(r.midnight).toMatchObject({ start: '2027-01-01', days: 31, percent: 0, resets: 'Resets in 31 days', perDay: 6100 });
  expect(r.beforeMidnight).toMatchObject({ start: '2026-12-01', days: 1 });
  expect(r.over).toEqual({ percent: 105, days: 21, perDay: 0, over: 10000, resets: 'Resets in 21 days', start: '2026-12-01', end: '2026-12-31' });
  expect(r.exactly).toMatchObject({ percent: 100, perDay: 0, over: 0 });
  expect(r.noLimits).toBeNull();
  expect(r.excluded).toMatchObject({ percent: 44, perDay: 5000 });
  expect(r.unlimited).toMatchObject({ percent: 44, perDay: 5000, over: 0 });
});

/* ---------- Categories (§4) ---------- */

test('categories: rename keeps history and limits; archive leaves the pickers; delete only if unused; 20 at most', async ({ run }) => {
  const r = await run((M) => {
    const A = M.actions;
    const C = M.categories;
    const today = '2026-12-11';
    const bm = M.budgetMonth.budgetMonthFor(today, 1);
    const e = { id: 'e1', type: 'out', name: 'Lunch', amount: 4800, categoryId: 'food', date: today, note: '', createdAt: 1 };
    let s = { ...M.state.defaultState(), entries: [e], budgets: [{ categoryId: 'food', limit: 120000 }, { categoryId: 'fun', limit: 30000 }] };
    const renamed = A.renameCategory(s, 'food', 'Meals').state;
    const clash = A.renameCategory(s, 'food', ' fun ');
    const tooLong = A.addCategory(s, { id: 'x', type: 'out', name: 'x'.repeat(25) });
    const sameAsIncome = A.addCategory(s, { id: 'x', type: 'out', name: 'Gift' });
    const archived = A.archiveCategory(renamed, 'fun');
    const restored = A.restoreCategory(archived, 'fun').state;
    const delUsed = A.deleteCategory(renamed, 'food');
    const delUnused = A.deleteCategory(renamed, 'school');
    // 11 built in; add 9 more → 20 active; a 21st is refused; archive one and it fits.
    let full = s;
    for (let i = 0; i < 9; i++) full = A.addCategory(full, { id: `c${i}`, type: 'out', name: `Extra ${i}` }).state;
    const twentyFirst = A.addCategory(full, { id: 'c99', type: 'out', name: 'One more' });
    const afterArchive = A.addCategory(A.archiveCategory(full, 'c0'), { id: 'c99', type: 'out', name: 'One more' });
    const moved = A.moveCategory(s, 'other', 0);
    return {
      name: C.categoryName('food', renamed),
      history: M.ledger.spentByCategory(renamed.entries, bm),
      limit: renamed.budgets.find((b) => b.categoryId === 'food')?.limit,
      clash: clash.ok,
      tooLong: tooLong.ok,
      sameAsIncome: sameAsIncome.ok,
      picker: C.pickerOrder(archived, 'out').map((c) => c.id),
      archivedLimit: archived.budgets.some((b) => b.categoryId === 'fun'),
      archivedName: C.categoryName('fun', archived),
      archivedValid: M.state.validateState({ ...archived, entries: [...archived.entries, { ...e, id: 'e2', categoryId: 'fun' }] }),
      restoredPicker: C.pickerOrder(restored, 'out').map((c) => c.id),
      delUsed,
      delUnused: delUnused.ok && !C.findCategory(delUnused.state, 'school'),
      active: C.activeCount(full),
      twentyFirst: twentyFirst.ok,
      afterArchive: afterArchive.ok,
      order: C.listCategories(moved, 'out').map((c) => c.id),
      valid: M.state.validateState(afterArchive.state),
    };
  });
  expect(r.name).toBe('Meals');
  expect(r.history).toEqual({ food: 4800 });
  expect(r.limit).toBe(120000);
  expect(r.clash).toBe(false);
  expect(r.tooLong).toBe(false);
  expect(r.sameAsIncome).toBe(true);
  expect(r.picker).toEqual(['food', 'transport', 'shopping', 'school', 'phone', 'other']);
  expect(r.archivedLimit).toBe(false);
  expect(r.archivedName).toBe('Fun');
  expect(r.archivedValid).toEqual([]);
  expect(r.restoredPicker).toContain('fun');
  expect(r.delUsed).toMatchObject({ ok: false, archive: true });
  expect(r.delUnused).toBe(true);
  expect(r.active).toBe(20);
  expect(r.twentyFirst).toBe(false);
  expect(r.afterArchive).toBe(true);
  expect(r.order).toEqual(['other', 'food', 'transport', 'shopping', 'fun', 'school', 'phone']);
  expect(r.valid).toEqual([]);
});

test('categories: pickers list the 6 most used first, then the rest in your order', async ({ run }) => {
  const r = await run((M) => {
    const e = (id, categoryId) => ({ id, type: 'out', name: 'x', amount: 100, categoryId, date: '2026-12-11', note: '', createdAt: 1 });
    const s = { ...M.state.defaultState(), entries: [e('1', 'phone'), e('2', 'phone'), e('3', 'fun'), e('4', 'phone'), e('5', 'fun'), e('6', 'school')] };
    return M.categories.pickerOrder(s, 'out').map((c) => c.id);
  });
  expect(r).toEqual(['phone', 'fun', 'school', 'food', 'transport', 'shopping', 'other']);
});

/* ---------- Search (§5) ---------- */

test('search: matches name, note, category and exact amount', async ({ run }) => {
  const r = await run((M) => {
    const e = (id, name, amount, categoryId = 'food', note = '') => ({ id, type: 'out', name, amount, categoryId, date: '2026-12-11', note, createdAt: 1 });
    const s = {
      ...M.state.defaultState(),
      entries: [e('a', 'Canteen lunch', 4800), e('b', 'Noodles', 4850, 'food', 'with Amy'), e('c', 'MTR', 1250, 'transport'), e('d', 'Gift card', 148000, 'shopping')],
    };
    const q = (text) => {
      const keys = M.search.searchKeys(s, text);
      return keys === null ? null : [...keys].sort();
    };
    return { name: q('canteen'), note: q('AMY'), category: q('transport'), amount: q('48'), amountCents: q('48.5'), dollars: q('$1,480'), empty: q('  '), none: q('zzz') };
  });
  expect(r.name).toEqual(['a']);
  expect(r.note).toEqual(['b']);
  expect(r.category).toEqual(['c']);
  expect(r.amount).toEqual(['a']);
  expect(r.amountCents).toEqual(['b']);
  expect(r.dollars).toEqual(['d']);
  expect(r.empty).toBeNull();
  expect(r.none).toEqual([]);
});

test('search: under 100ms for 5,000 entries', async ({ run }) => {
  const ms = await run((M) => {
    const entries = [];
    for (let i = 0; i < 5000; i++) {
      entries.push({ id: `e${i}`, type: 'out', name: `Thing ${i}`, amount: 100 + i, categoryId: i % 2 ? 'food' : 'fun', date: '2026-12-11', note: i % 7 ? '' : 'a note', createdAt: i });
    }
    const s = { ...M.state.defaultState(), entries };
    const t0 = performance.now();
    for (const q of ['t', 'th', 'thi', 'thing 4', '48', 'food', 'note']) M.search.searchKeys(s, q);
    return (performance.now() - t0) / 7;
  });
  expect(ms).toBeLessThan(100);
});

/* ---------- Fix my balance (§9) ---------- */

test('fix balance: exact cents up and down, outside income, spending, limits and streaks; unchanged saves nothing', async ({ run }) => {
  const r = await run((M) => {
    const today = '2026-12-11';
    const bm = M.budgetMonth.budgetMonthFor(today, 1);
    const base = { ...M.state.defaultState(), entries: [{ id: 'i1', type: 'in', name: 'Pay', amount: 100000, categoryId: 'pay', date: '2026-12-01', note: '', createdAt: 0 }] };
    const up = M.actions.fixBalance(base, 103750, { id: 'a1', date: today, createdAt: 1 });
    const down = M.actions.fixBalance(up.state, 103750 - 1220, { id: 'a2', date: today, createdAt: 2 });
    const same = M.actions.fixBalance(down.state, 102530, { id: 'a3', date: today, createdAt: 3 });
    const below = M.actions.fixBalance({ ...down.state, goals: [{ id: 'g', name: 'G', target: 500000, deadline: null }], goalMoves: [{ id: 'm', goalId: 'g', amount: 102530, date: today, createdAt: 4 }] }, 100000, { id: 'a4', date: today, createdAt: 5 });
    const s = down.state;
    return {
      up: up.entry,
      down: down.entry,
      total: M.ledger.totals(s).total,
      period: M.ledger.periodTotals(s.entries, bm),
      spent: M.ledger.spentByCategory(s.entries, bm),
      streak: M.habits.loggingStreak(s, today).current,
      same: same.state === down.state && same.entry === null,
      below: M.ledger.totals(below.state).available,
      valid: M.state.validateState(s),
      opening: M.actions.fixBalance(M.state.defaultState(), 52000, { id: 'o', date: today, createdAt: 1, opening: true }).entry.name,
      csv: M.csv.toCSV(s).split('\r\n')[2],
    };
  });
  expect(r.up).toMatchObject({ type: 'in', amount: 3750, categoryId: 'adjust', name: 'Balance adjustment' });
  expect(r.down).toMatchObject({ type: 'out', amount: 1220, categoryId: 'adjust' });
  expect(r.total).toBe(102530);
  expect(r.period).toEqual({ income: 100000, spending: 0, net: 100000 });
  expect(r.spent).toEqual({});
  expect(r.streak).toBe(0);
  expect(r.same).toBe(true);
  expect(r.below).toBe(-2530);
  expect(r.valid).toEqual([]);
  expect(r.opening).toBe('Opening balance');
  expect(r.csv).toBe('2026-12-11,Balance fix (up),Balance adjustment,Adjustment,37.50,');
});

test('needs attention: goals holding more than the total come first', async ({ run }) => {
  const r = await run((M) => {
    const today = '2026-12-11';
    const base = M.state.defaultState();
    const entry = (amount, type = 'in') => ({ id: `e${amount}${type}`, type, name: 'x', amount, categoryId: type === 'in' ? 'allowance' : 'food', date: today, note: '', createdAt: 1 });
    const goal = { id: 'g', name: 'Trip', target: 500000 };
    const move = (amount) => ({ id: 'm', goalId: 'g', amount, date: today, createdAt: 1 });
    const s = (entries, moves) => ({ ...base, entries, goals: [goal], goalMoves: moves });
    return {
      fine: M.suggest.needsAttention(s([entry(100000)], [move(50000)]), today),
      short: M.suggest.needsAttention(s([entry(100000), entry(80000, 'out')], [move(50000)]), today),
    };
  });
  expect(r.fine).toEqual([]);
  expect(r.short[0]).toEqual({ kind: 'short', short: 30000 });
});

/* ---------- Back up reminder and the badge (§8, §10) ---------- */

test('backup reminder: never backed up with anything entered, or 14+ days since; not otherwise', async ({ run }) => {
  const r = await run((M) => {
    const { backupReminder } = M.reminders;
    const today = '2026-12-11';
    const e = (i) => ({ id: `e${i}`, type: 'out', name: 'x', amount: 100, categoryId: 'food', date: today, note: '', createdAt: i });
    const at = (date) => new Date(`${date}T09:00:00`).getTime();
    const s = (n, last) => ({ ...M.state.defaultState(), entries: Array.from({ length: n }, (_, i) => e(i)), ui: { ...M.state.defaultState().ui, lastBackupAt: last } });
    return {
      nothing: backupReminder(s(0, null), today),
      settingsOnly: backupReminder({ ...s(0, null), settings: { ...M.state.defaultState().settings, theme: 'apple-dark' } }, today),
      one: backupReminder(s(1, null), today),
      goalOnly: backupReminder({ ...s(0, null), goals: [{ id: 'g', name: 'Trip', target: 100000 }] }, today),
      limitOnly: backupReminder({ ...s(0, null), budgets: [{ categoryId: 'food', limit: 120000 }] }, today),
      thirteen: backupReminder(s(50, at('2026-11-28')), today),
      fourteen: backupReminder(s(50, at('2026-11-27')), today),
      file: M.reminders.backupFileName(today),
    };
  });
  expect(r.nothing).toBeNull();
  expect(r.settingsOnly).toBeNull();
  expect(r.one).toEqual({ days: null });
  expect(r.goalOnly).toEqual({ days: null });
  expect(r.limitOnly).toEqual({ days: null });
  expect(r.thirteen).toBeNull();
  expect(r.fourteen).toEqual({ days: 14 });
  expect(r.file).toBe('budget-bird-backup-2026-12-11.json');
});

test('badge count: bills overdue or due within 3 days', async ({ run }) => {
  const r = await run((M) => {
    const bill = (id, start) => ({ id, name: id, amount: 100, categoryId: 'phone', start, every: { unit: 'month', n: 1 }, skipped: [] });
    const s = { ...M.state.defaultState(), bills: [bill('overdue', '2026-12-05'), bill('soon', '2026-12-14'), bill('later', '2026-12-15')] };
    const paid = M.bills.markPaid(s, 'overdue', '2026-12-05', { id: 'p', date: '2026-12-11', createdAt: 1 });
    return { count: M.reminders.badgeCount(s, '2026-12-11'), afterPaying: M.reminders.badgeCount(paid, '2026-12-11'), none: M.reminders.badgeCount(M.state.defaultState(), '2026-12-11') };
  });
  expect(r).toEqual({ count: 2, afterPaying: 1, none: 0 });
});

/* ---------- Face ID: the signature check (§2) ---------- */

test('webauthn: a valid ES256 signature over this challenge unlocks; anything else does not', async ({ run }) => {
  const r = await run(async (M) => {
    const W = M.webauthn;
    const enc = new TextEncoder();
    const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const other = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = W.toB64url(await crypto.subtle.exportKey('spki', pair.publicKey));
    const origin = 'https://example.github.io';
    const rpId = 'example.github.io';
    const challenge = W.randomChallenge();
    async function assertion({ key = pair.privateKey, flags = 0x05, chal = challenge, type = 'webauthn.get', org = origin, rp = rpId } = {}) {
      const auth = new Uint8Array(37);
      auth.set(await sha(enc.encode(rp)), 0);
      auth[32] = flags;
      const clientDataJSON = enc.encode(JSON.stringify({ type, challenge: W.toB64url(chal), origin: org }));
      const signed = new Uint8Array(37 + 32);
      signed.set(auth, 0);
      signed.set(await sha(clientDataJSON), 37);
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, signed));
      return { publicKey: spki, challenge, origin, rpId, clientDataJSON, authenticatorData: auth, signature: W.rawToDer(raw) };
    }
    const flip = async () => {
      const a = await assertion();
      a.signature = a.signature.slice();
      a.signature[a.signature.length - 3] ^= 1;
      return a;
    };
    const der = W.rawToDer(new Uint8Array(64).fill(0x80));
    return {
      valid: await W.verifyAssertion(await assertion()),
      badSignature: await W.verifyAssertion(await flip()),
      otherKey: await W.verifyAssertion(await assertion({ key: other.privateKey })),
      oldChallenge: await W.verifyAssertion({ ...(await assertion({ chal: W.randomChallenge() })), challenge }),
      notVerified: await W.verifyAssertion(await assertion({ flags: 0x01 })),
      wrongOrigin: await W.verifyAssertion(await assertion({ org: 'https://evil.example' })),
      wrongSite: await W.verifyAssertion(await assertion({ rp: 'evil.example' })),
      createNotGet: await W.verifyAssertion(await assertion({ type: 'webauthn.create' })),
      garbage: await W.verifyAssertion({ publicKey: spki, challenge, origin, rpId, clientDataJSON: new Uint8Array(3), authenticatorData: new Uint8Array(3), signature: new Uint8Array(3) }),
      roundTrip: [...W.derToRaw(der)].every((x) => x === 0x80),
      b64: W.toB64url(W.fromB64url('AQID_-8')),
    };
  });
  expect(r).toEqual({
    valid: true,
    badSignature: false,
    otherKey: false,
    oldChallenge: false,
    notVerified: false,
    wrongOrigin: false,
    wrongSite: false,
    createNotGet: false,
    garbage: false,
    roundTrip: true,
    b64: 'AQID_-8',
  });
});
