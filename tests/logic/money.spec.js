import { test, expect } from '../helpers.js';
import { manyEntries } from '../fixtures/sample.js';

test('parses typed amounts into whole cents without floats', async ({ run }) => {
  const r = await run((M) =>
    ['48', '48.5', '48.50', '.5', '1,200.00', 'HK$9', ' 0.10 ', '0', '', '.', 'abc', '1.234', '-5', '1e3', '12.3.4'].map((s) => M.money.parseAmount(s)),
  );
  expect(r).toEqual([4800, 4850, 4850, 50, 120000, 900, 10, 0, null, null, null, null, null, null, null]);
});

test('0.10 + 0.20 is exactly 30 cents', async ({ run }) => {
  const r = await run((M) => M.money.sum([M.money.parseAmount('0.10'), M.money.parseAmount('0.20')]));
  expect(r).toBe(30);
});

test('formats cents for display', async ({ run }) => {
  const r = await run((M) => {
    const f = M.money.formatMoney;
    return [
      f(4800),
      f(4800, { sign: 'out' }),
      f(50000, { sign: 'in' }),
      f(72000, { compact: true }),
      f(72050, { compact: true }),
      f(123456789),
      f(-1),
      M.money.formatPair(72000, 100000),
      M.money.toPlain(120050),
      M.money.toInput(4800),
      M.money.toInput(4850),
    ];
  });
  expect(r).toEqual(['HK$48.00', '−HK$48.00', '+HK$500.00', 'HK$720', 'HK$720.50', 'HK$1,234,567.89', '−HK$0.01', 'HK$720 / 1,000', '1200.50', '48', '48.50']);
});

test('integer percent and division helpers', async ({ run }) => {
  const r = await run((M) => [M.money.percentOf(12345, 10), M.money.percentOf(999, 33), M.money.divFloor(-7, 2), M.money.divCeil(7, 2), M.money.divCeil(6, 2)]);
  expect(r).toEqual([1234, 329, -4, 4, 3]);
});

test('sum refuses non-cent values', async ({ run }) => {
  const r = await run((M) => {
    try {
      M.money.sum([1, 2.5]);
      return 'no error';
    } catch (e) {
      return e.name;
    }
  });
  expect(r).toBe('TypeError');
});

test('totals across 1,000 entries match an exact BigInt sum', async ({ run }) => {
  const entries = manyEntries(1000);
  let expected = 0n;
  for (const e of entries) expected += e.type === 'in' ? BigInt(e.amount) : -BigInt(e.amount);
  const r = await run((M, entries) => {
    const s = { ...M.state.defaultState(), entries };
    return { totals: M.ledger.totals(s), valid: M.state.validateState(s) };
  }, entries);
  expect(r.valid).toEqual([]);
  expect(BigInt(r.totals.total)).toBe(expected);
  expect(r.totals.available).toBe(r.totals.total);
  expect(Number.isInteger(r.totals.total)).toBe(true);
});

test('1,000 entries of HK$0.10 total exactly HK$100.00', async ({ run }) => {
  const r = await run((M) => {
    const entries = Array.from({ length: 1000 }, (_, i) => ({ id: `t${i}`, type: 'in', name: 'Ten cents', amount: M.money.parseAmount('0.10'), categoryId: 'gift', date: '2026-12-01', note: '', createdAt: i }));
    return M.money.formatMoney(M.ledger.totals({ ...M.state.defaultState(), entries }).total);
  });
  expect(r).toBe('HK$100.00');
});
