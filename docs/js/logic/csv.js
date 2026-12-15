// CSV export. Any cell that starts with a formula character is defused with a leading
// apostrophe, so a spreadsheet shows it as text instead of running it.
import { toPlain } from './money.js';
import { currencyOf } from './state.js';
import { categoryName, ADJUST } from './categories.js';

const FORMULA_START = /^[=+\-@\t\r]/;

export function defuse(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return FORMULA_START.test(s) ? `'${s}` : s;
}

export function csvCell(value) {
  const s = defuse(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const entryKind = (e) =>
  e.categoryId === ADJUST ? (e.type === 'in' ? 'Balance fix (up)' : 'Balance fix (down)') : e.owedId ? (e.type === 'in' ? 'Paid back to you' : 'You paid back') : e.type === 'in' ? 'Income' : 'Spending';

/** Amounts are positive; the Type column says which way the money went. */
export function toCSV(state) {
  const goalName = new Map(state.goals.map((g) => [g.id, g.name]));
  const rows = [];
  for (const e of state.entries) {
    rows.push({
      date: e.date,
      at: e.createdAt,
      cells: [e.date, entryKind(e), e.name, categoryName(e.categoryId, state), toPlain(e.amount), e.share === undefined ? e.note : [`Your share ${toPlain(e.share)}`, e.note].filter(Boolean).join('. ')],
    });
  }
  for (const m of state.goalMoves) {
    rows.push({
      date: m.date,
      at: m.createdAt,
      cells: [m.date, m.amount > 0 ? 'Into goal' : 'Out of goal', goalName.get(m.goalId) ?? 'Goal', '', toPlain(Math.abs(m.amount)), m.entryId ? 'Automatic saving' : ''],
    });
  }
  rows.sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
  const header = ['Date', 'Type', 'Name', 'Category', `Amount (${currencyOf(state)})`, 'Note'];
  return [header, ...rows.map((r) => r.cells)].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
