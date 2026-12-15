// A month to review, for tests and screenshots only: November 2026 (or `month`) seen from
// 11 Dec 2026, with seven spending categories (so the donut shows five and Other) and limits on
// four of them. `over`: Transport and Fun end over their limits; otherwise every limit holds.
import { emptyState } from './sample.js';

export function reviewState({ over = true, theme = 'budget-bird', hidden = false, month = '2026-11' } = {}) {
  const s = emptyState();
  s.settings.theme = theme;
  if (hidden) s.settings.hideAmounts = true;
  s.budgets = [
    { categoryId: 'food', limit: 150000 },
    { categoryId: 'transport', limit: 45000 },
    { categoryId: 'fun', limit: 40000 },
    { categoryId: 'shopping', limit: 60000 },
  ];
  let n = 0;
  let t = 1_764_000_000_000;
  const add = (date, name, categoryId, amount, type = 'out') =>
    s.entries.push({ id: `r${++n}`, type, name, amount, categoryId, date, note: '', createdAt: (t += 1000) });
  add(`${month}-01`, 'Allowance', 'allowance', 340000, 'in');
  const food = [['02', 4850], ['04', 12800], ['06', 9600], ['09', 15200], ['11', 8800], ['13', 22400], ['16', 7650], ['19', 13300], ['22', 9900], ['25', 11200], ['28', 6800], ['30', 5950]];
  for (const [d, a] of food) add(`${month}-${d}`, 'Lunch', 'food', a);
  const transport = over ? [['03', 12800], ['10', 13600], ['17', 12400], ['24', 12400]] : [['03', 9800], ['10', 9600], ['17', 9600], ['24', 9600]];
  for (const [d, a] of transport) add(`${month}-${d}`, 'Octopus top-up', 'transport', a);
  add(`${month}-08`, 'Sneakers', 'shopping', 32000);
  add(`${month}-21`, 'Hoodie', 'shopping', 13500);
  const fun = over ? [['07', 16800], ['15', 18000], ['29', 12000]] : [['07', 12800], ['15', 12400], ['29', 10000]];
  for (const [d, a] of fun) add(`${month}-${d}`, 'Cinema', 'fun', a);
  add(`${month}-12`, 'Notebooks', 'school', 21000);
  add(`${month}-15`, 'Phone plan', 'phone', 9800);
  add(`${month}-26`, 'Gift wrap', 'other', 4500);
  // This month so far.
  add('2026-12-01', 'Allowance', 'allowance', 340000, 'in');
  add('2026-12-02', 'Lunch', 'food', 5200);
  add('2026-12-05', 'Octopus top-up', 'transport', 10000);
  return s;
}
