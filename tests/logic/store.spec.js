import { test, expect } from '../helpers.js';

test('a damaged save is kept aside and never overwritten', async ({ run }) => {
  const r = await run((M) => {
    const { KEY, DAMAGED, loadState } = M.store;
    localStorage.setItem(KEY, '{"version":1, broken');
    const first = loadState(localStorage);
    const afterFirst = [localStorage.getItem(KEY), localStorage.getItem(DAMAGED)];
    // Loading again with the same text doesn't make a second copy.
    loadState(localStorage);
    // A different damaged save goes to a new key; the first copy stays.
    localStorage.setItem(KEY, '[]');
    const second = loadState(localStorage);
    return {
      status: first.status,
      copiedTo: first.copiedTo,
      afterFirst,
      second: second.copiedTo,
      firstCopy: localStorage.getItem(DAMAGED),
      secondCopy: localStorage.getItem(DAMAGED + '.2'),
      third: localStorage.getItem(DAMAGED + '.3'),
    };
  });
  expect(r).toEqual({
    status: 'damaged',
    copiedTo: 'budgetbird.state.v1.damaged',
    afterFirst: ['{"version":1, broken', '{"version":1, broken'],
    second: 'budgetbird.state.v1.damaged.2',
    firstCopy: '{"version":1, broken',
    secondCopy: '[]',
    third: null,
  });
});

test('a valid save loads; a new device starts empty', async ({ run }) => {
  const r = await run((M) => {
    const { KEY, loadState, saveState } = M.store;
    localStorage.removeItem(KEY);
    const fresh = loadState(localStorage).status;
    saveState(localStorage, M.state.defaultState());
    return [fresh, loadState(localStorage).status];
  });
  expect(r).toEqual(['new', 'ok']);
});

test('reset removes only budgetbird.* keys', async ({ run }) => {
  const r = await run((M) => {
    const keep = { 'other.app': '1', '1600.goal': '1550', budgetbirdX: 'not ours', 'my.budgetbird.thing': 'x', 'balance.state.v1': 'another app' };
    for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v);
    localStorage.setItem('budgetbird.state.v1', '{}');
    localStorage.setItem('budgetbird.state.v1.damaged', 'x');
    localStorage.setItem('budgetbird.something', 'y');
    const removed = M.store.resetAll(localStorage).sort();
    const left = {};
    for (let i = 0; i < localStorage.length; i++) left[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    return { removed, left };
  });
  expect(r.removed).toEqual(['budgetbird.something', 'budgetbird.state.v1', 'budgetbird.state.v1.damaged']);
  expect(r.left).toEqual({ 'other.app': '1', '1600.goal': '1550', budgetbirdX: 'not ours', 'my.budgetbird.thing': 'x', 'balance.state.v1': 'another app' });
});

test('Bird flights: on by default, optional in older saves, and only ever true or false', async ({ run }) => {
  const r = await run((M) => {
    const { defaultState, validateState } = M.state;
    const { setSettings } = M.actions;
    const s = defaultState();
    const old = defaultState();
    delete old.settings.flights;
    const bad = defaultState();
    bad.settings.flights = 'yes';
    return {
      byDefault: s.settings.flights,
      valid: validateState(s),
      older: validateState(old),
      bad: validateState(bad),
      off: setSettings(s, { flights: false }).settings.flights,
      refused: setSettings(s, { flights: 1 }) === s,
    };
  });
  expect(r).toEqual({ byDefault: true, valid: [], older: [], bad: ['settings.flights'], off: false, refused: true });
});
