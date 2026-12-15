import { test, expect } from '../helpers.js';

test('monthly dates clamp to the month end and come back', async ({ run }) => {
  const r = await run((M) => {
    const a = M.dates.addMonths;
    return [a('2027-01-31', 1), a('2028-01-31', 1), a('2027-01-31', 2), a('2028-02-29', 12), a('2027-12-31', 2), a('2027-01-30', 1), a('2027-03-31', -1), a('2027-05-31', 1)];
  });
  expect(r).toEqual(['2027-02-28', '2028-02-29', '2027-03-31', '2029-02-28', '2028-02-29', '2027-02-28', '2027-02-28', '2027-06-30']);
});

test('day numbers round-trip for every day from 2000 to 2100', async ({ run }) => {
  const r = await run((M) => {
    const { toDayNumber, fromDayNumber, addDays } = M.dates;
    let d = '2000-01-01';
    let n = toDayNumber(d);
    let count = 0;
    while (d <= '2100-12-31') {
      if (toDayNumber(d) !== n || fromDayNumber(n) !== d) return `broke at ${d}`;
      d = addDays(d, 1);
      n++;
      count++;
    }
    return count;
  });
  expect(r).toBe(36890);
});

test('day arithmetic, weekdays and headers', async ({ run }) => {
  const r = await run((M) => {
    const D = M.dates;
    return [
      D.addDays('2026-12-31', 1),
      D.addDays('2028-03-01', -1),
      D.diffDays('2026-12-11', '2027-01-14'),
      D.weekday('2026-12-11'),
      D.dayHeader('2026-12-11', '2026-12-11'),
      D.dayHeader('2026-12-10', '2026-12-11'),
      D.dayHeader('2026-12-09', '2026-12-11'),
      D.dayHeader('2025-12-09', '2026-12-11'),
      D.isValidDate('2027-02-29'),
      D.isValidDate('2028-02-29'),
    ];
  });
  expect(r).toEqual(['2027-01-01', '2028-02-29', 34, 5, 'Today', 'Yesterday', '9 Dec', '9 Dec 2025', false, true]);
});
