// The bird's check when spending first takes a category over its limit, its messages, and the
// six-preset cap (QUICK-SPEND-AND-BIRD-CHECK.md §1–3, the check revised by Max on 2026-12-15).
import { test, expect } from '../helpers.js';

test('overCheck: asks only when a spend takes its category from within its limit to over it this budget month', async ({ run }) => {
  const r = await run((M) => {
    const { overCheck } = M.overspend;
    const bm = M.budgetMonth.budgetMonthFor('2026-12-11', 1);
    const e = (id, amount, extra = {}) => ({ id, type: 'out', name: 'x', amount, categoryId: 'food', date: '2026-12-05', note: '', createdAt: 1, ...extra });
    const state = {
      ...M.state.defaultState(),
      budgets: [{ categoryId: 'food', limit: 10000 }],
      entries: [e('a', 6000), e('old', 50000, { date: '2026-11-20' }), e('in', 90000, { type: 'in', categoryId: 'allowance' })],
    };
    const spend = (amount, extra) => overCheck(state, bm, e('new', amount, extra));
    const over = { ...state, entries: [...state.entries, e('b', 5000)] }; // 110 of 100: already over
    return {
      crosses: spend(4001),
      exactlyAtLimit: spend(4000),
      under: spend(100),
      alreadyOver: overCheck(over, bm, e('new', 1)),
      income: spend(9000, { type: 'in', categoryId: 'allowance' }),
      billPaid: spend(9000, { billId: 'b1' }),
      noLimit: spend(90000, { categoryId: 'shopping' }),
      lastMonth: spend(9000, { date: '2026-11-30' }),
      editRaises: overCheck(state, bm, e('a', 10001), state.entries[0]),
      editLowers: overCheck(over, bm, e('b', 4000), over.entries.at(-1)),
      editSame: overCheck(over, bm, e('b', 5000), over.entries.at(-1)),
      editIntoThisMonth: overCheck(state, bm, e('old', 50000), state.entries[1]),
    };
  });
  expect(r.crosses).toEqual({ categoryId: 'food', limit: 10000, spent: 10001, over: 1 });
  expect(r.exactlyAtLimit).toBeNull();
  expect(r.under).toBeNull();
  expect(r.alreadyOver).toBeNull(); // it asked when the category crossed
  expect(r.income).toBeNull();
  expect(r.billPaid).toBeNull();
  expect(r.noLimit).toBeNull();
  expect(r.lastMonth).toBeNull();
  expect(r.editRaises).toEqual({ categoryId: 'food', limit: 10000, spent: 10001, over: 1 });
  expect(r.editLowers).toBeNull();
  expect(r.editSame).toBeNull();
  expect(r.editIntoThisMonth).toMatchObject({ over: 46000 });
});

test('messages: 50 checks in a row (seeded) never repeat one twice in a row, and all five are used', async ({ run }) => {
  const r = await run((M) => {
    // mulberry32: a small seeded random number generator
    let a = 20261214;
    const rand = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const { pickMessage, MESSAGES } = M.overspend;
    const picks = [];
    let prev = null;
    for (let i = 0; i < 50; i++) picks.push((prev = pickMessage(prev, rand)));
    // The edges of rand: 0 and just under 1 stay in range and still skip the last one.
    const edges = [0, 0.999999].flatMap((v) => [null, 0, 4].map((p) => pickMessage(p, () => v)));
    return { picks, n: MESSAGES.length, edges };
  });
  expect(r.picks).toHaveLength(50);
  for (let i = 1; i < r.picks.length; i++) expect(r.picks[i]).not.toBe(r.picks[i - 1]);
  expect(new Set(r.picks).size).toBe(5);
  expect(r.edges).toEqual([0, 1, 0, 4, 4, 3]);
  for (const p of r.picks) expect(p >= 0 && p < r.n).toBe(true);
});

test('messages are filled with the amount, name, category and how far over', async ({ run }) => {
  const [r, unnamed] = await run((M) => {
    const words = { amount: 'HK$600.00', name: 'Rice cooker', category: 'Food', over: 'HK$53.00' };
    const fill = (w) => M.overspend.MESSAGES.map((_, i) => M.overspend.fillMessage(i, w));
    return [fill(words), fill({ ...words, name: null })];
  });
  // An entry with no name of its own is "this", capitalised where it starts a sentence.
  expect(unnamed[1]).toBe('This takes Food HK$53.00 over its limit.');
  expect(unnamed[2]).toBe('HK$600.00 on this puts Food HK$53.00 over.');
  expect(unnamed[3]).toBe('With this, Food goes HK$53.00 over.');
  expect(r[0]).toBe('That puts Food HK$53.00 over.');
  expect(r[1]).toBe('Rice cooker takes Food HK$53.00 over its limit.');
  expect(r[2]).toBe('HK$600.00 on Rice cooker puts Food HK$53.00 over.');
  expect(r[4]).toBe('That makes Food HK$53.00 over this month.');
  // Plain facts: never a question about a purchase that may be paid already.
  for (const m of [...r, ...unnamed]) {
    expect(m).not.toMatch(/[{}?]/);
    expect(m).toMatch(/\.$/);
  }
});

test('presets: six of a type at most, a 7th is refused; reorder swaps within a type', async ({ run }) => {
  const r = await run((M) => {
    const { addPreset, movePreset, canAddPreset, MAX_PRESETS } = M.actions;
    let s = M.state.defaultState();
    const p = (id, type = 'out') => ({ id, name: id, type, amount: 100, categoryId: type === 'out' ? 'food' : 'allowance' });
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) s = addPreset(s, p(id));
    const six = s;
    const seventh = addPreset(s, p('g'));
    s = addPreset(s, p('i1', 'in')); // a different type has its own six
    const order = (st) => st.presets.map((x) => x.id).join('');
    return {
      max: MAX_PRESETS,
      refused: seventh === six,
      canOut: canAddPreset(s, 'out'),
      canIn: canAddPreset(s, 'in'),
      withIncome: order(s),
      bUp: order(movePreset(s, 'b', -1)),
      aUp: order(movePreset(s, 'a', -1)),
      fDown: order(movePreset(s, 'f', 1)),
      skipsIncome: order(movePreset({ ...s, presets: [p('x'), p('i', 'in'), p('y')] }, 'y', -1)),
    };
  });
  expect(r).toEqual({
    max: 6,
    refused: true,
    canOut: false,
    canIn: true,
    withIncome: 'abcdefi1',
    bUp: 'bacdefi1',
    aUp: 'abcdefi1',
    fDown: 'abcdefi1',
    skipsIncome: 'yix',
  });
});

test('"Ask before going over budget" is on by default, optional in old saves, and must be true or false', async ({ run }) => {
  const r = await run((M) => {
    const s = M.state.defaultState();
    const old = structuredClone(s);
    delete old.settings.askOver;
    const bad = structuredClone(s);
    bad.settings.askOver = 'yes';
    return {
      byDefault: s.settings.askOver,
      oldOk: M.state.validateState(old).length,
      bad: M.state.validateState(bad),
      off: M.actions.setSettings(s, { askOver: false }).settings.askOver,
      refused: M.actions.setSettings(s, { askOver: 1 }) === s,
    };
  });
  expect(r).toEqual({ byDefault: true, oldOk: 0, bad: ['settings.askOver'], off: false, refused: true });
});
