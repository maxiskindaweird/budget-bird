import { test, expect } from '../helpers.js';

// Any currency, in the phone's own number style (the tests' browser is en-US unless set).

test('formats in the chosen currency and number style', async ({ run }) => {
  const r = await run((M) => {
    const { formatMoney: f, formatPair, setCurrency, setLocale, toInput, setAmountsHidden } = M.money;
    const out = {};
    for (const [locale, code] of [['en-US', 'USD'], ['en-US', 'HKD'], ['en-GB', 'GBP'], ['de-DE', 'EUR'], ['fr-FR', 'EUR'], ['ja-JP', 'JPY'], ['en-IN', 'INR'], ['ar-EG', 'EGP']]) {
      setLocale(locale);
      setCurrency(code);
      const row = [f(123450), f(4800, { sign: 'out' }), f(72000, { compact: true }), formatPair(72000, 100000), toInput(4850)];
      setAmountsHidden(true);
      row.push(f(4800), f(4800, { symbol: false }));
      setAmountsHidden(false);
      // Spaces may be no-break ones. (Chromium's full-width yen sign is made the plain one.)
      out[`${locale} ${code}`] = row.map((t) => t.replace(/[\u00a0\u202f]/g, ' '));
    }
    return out;
  });
  expect(r['en-US USD']).toEqual(['$1,234.50', '−$48.00', '$720', '$720 / 1,000', '48.50', '$••••', '••••']);
  expect(r['en-US HKD']).toEqual(['HK$1,234.50', '−HK$48.00', 'HK$720', 'HK$720 / 1,000', '48.50', 'HK$••••', '••••']);
  expect(r['en-GB GBP']).toEqual(['£1,234.50', '−£48.00', '£720', '£720 / 1,000', '48.50', '£••••', '••••']);
  expect(r['de-DE EUR']).toEqual(['1.234,50 €', '−48,00 €', '720 €', '720 € / 1.000', '48,50', '•••• €', '••••']);
  expect(r['fr-FR EUR'][0]).toBe('1 234,50 €');
  // Yen has no minor unit: whole yen, rounded half up.
  expect(r['ja-JP JPY'].slice(0, 5)).toEqual(['¥1,235', '−¥48', '¥720', '¥720 / 1,000', '49']);
  expect(r['en-IN INR'][0]).toBe('₹1,234.50');
  // Western digits always, even where the language writes others.
  expect(r['ar-EG EGP'][0]).toMatch(/1,234\.50|1٬234٫50|1.234,50/);
  expect(r['ar-EG EGP'][0]).not.toMatch(/[٠-٩]/);
});

test('parses either decimal point, the currency symbol and the code', async ({ run }) => {
  const r = await run((M) => {
    const { parseAmount: p, setCurrency, setLocale } = M.money;
    const cases = ['48', '48.5', '48,5', '4,80', '1,200', '1.200', '1,234.50', '1.234,50', '1 234,50', '12,345,678', '€9', '9 €', 'eur 9', '0,125', '1.2.3', '1,2.3.4'];
    setLocale('en-US');
    setCurrency('EUR');
    const us = cases.map(p);
    setLocale('de-DE');
    const de = cases.map(p);
    setLocale('ja-JP');
    setCurrency('JPY');
    const yen = ['500', '1,200', '1.5', '500.00', '¥500', 'JPY 500'].map(p);
    return { us, de, yen };
  });
  expect(r.us).toEqual([4800, 4850, 4850, 480, 120000, null, 123450, 123450, 123450, 1234567800, 900, 900, 900, null, null, null]);
  // In German "." groups thousands and "," is the point: a lone "1.200" is twelve hundred, and
  // "1,200" or "12,345,678" isn't an amount.
  expect(r.de).toEqual([4800, 4850, 4850, 480, null, 120000, 123450, 123450, 123450, null, 900, 900, 900, null, 12300, null]);
  expect(r.yen).toEqual([50000, 120000, null, 50000, 50000, 50000]);
});

test('guesses the currency from the phone’s language and region', async ({ run }) => {
  const r = await run((M) => {
    const g = M.currency.guessCurrency;
    return [g(['en-HK']), g(['zh-Hant-HK']), g(['en-US']), g(['de-DE']), g(['fr-CA']), g(['en-GB']), g(['ja']), g(['en', 'en-AU']), g(['es-419']), g([]), g(['nonsense!'])];
  });
  expect(r).toEqual(['HKD', 'HKD', 'USD', 'EUR', 'CAD', 'GBP', 'JPY', 'AUD', 'USD', 'USD', 'USD']);
});

test('the currency is saved, checked on import, and an old save without one is HK$', async ({ run }) => {
  const r = await run((M) => {
    const s = M.state.defaultState({ currency: 'EUR' });
    const old = { ...s, settings: { ...s.settings } };
    delete old.settings.currency;
    const bad = { ...s, settings: { ...s.settings, currency: 'XYZ' } };
    return {
      fresh: s.settings.currency,
      ok: M.state.validateState(s),
      old: M.state.validateState(old),
      oldCurrency: M.state.currencyOf(old),
      bad: M.state.validateState(bad),
      set: M.actions.setSettings(s, { currency: 'JPY' }).settings.currency,
      refused: M.actions.setSettings(s, { currency: 'nope' }).settings.currency,
      backup: JSON.parse(M.backup.exportBackup(M.actions.setSettings(s, { currency: 'JPY' }), 0)).state.settings.currency,
      list: M.currency.currencyList().length,
      named: M.currency.currencyList().find((c) => c.code === 'HKD').name,
    };
  });
  expect(r.fresh).toBe('EUR');
  expect(r.ok).toEqual([]);
  expect(r.old).toEqual([]);
  expect(r.oldCurrency).toBe('HKD');
  expect(r.bad).toEqual(['settings.currency']);
  expect(r.set).toBe('JPY');
  expect(r.refused).toBe('EUR');
  expect(r.backup).toBe('JPY');
  expect(r.list).toBeGreaterThan(140);
  expect(r.named).toBe('Hong Kong Dollar');
});

test('splits and automatic saving stay in whole yen', async ({ run }) => {
  const r = await run((M) => {
    M.money.setCurrency('JPY');
    const three = M.owed.planSplit(100000, { people: 3 });
    const named = M.owed.planSplit(100000, { names: ['Amy', 'Ben', 'Cy'] });
    M.money.setCurrency('HKD');
    const cents = M.owed.planSplit(100000, { people: 3 });
    return { three: [three.share, three.owed[0].amount], named: [named.share, ...named.owed.map((o) => o.amount)], cents: [cents.share, cents.owed[0].amount] };
  });
  expect(r.three).toEqual([33400, 66600]);
  expect(r.named).toEqual([25000, 25000, 25000, 25000]);
  expect(r.cents).toEqual([33334, 66666]);
});
