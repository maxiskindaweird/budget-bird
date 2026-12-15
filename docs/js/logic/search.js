// Activity search (FEATURES-2.md §5): name, note, category and amount. A query that reads as
// an amount also matches that amount exactly ("48" finds 48.00, "48.5" finds 48.50, "$1,200"
// finds $1,200.00). The text to search is built once per state and kept, so each
// keystroke only scans it: well under 100ms for 5,000 entries.
import { parseAmount } from './money.js';
import { categoryName } from './categories.js';

const indexes = new WeakMap();

/** Every searchable record: entries and goal moves, keyed as the feed keys them. */
export function searchIndex(state) {
  let index = indexes.get(state);
  if (index) return index;
  const goals = new Map(state.goals.map((g) => [g.id, g.name]));
  const names = new Map();
  const catName = (id) => {
    if (!names.has(id)) names.set(id, categoryName(id, state));
    return names.get(id);
  };
  index = [];
  for (const e of state.entries) {
    index.push({ key: e.id, amount: e.amount, text: `${e.name}\n${e.note}\n${catName(e.categoryId)}`.toLocaleLowerCase() });
  }
  for (const m of state.goalMoves) {
    const goal = goals.get(m.goalId) ?? 'Goal';
    index.push({ key: m.id, amount: Math.abs(m.amount), text: `${m.amount > 0 ? 'to' : 'from'} ${goal}\ngoal`.toLocaleLowerCase() });
  }
  indexes.set(state, index);
  return index;
}

/** The keys of every record matching `query`, or null when the query is empty (no search). */
export function searchKeys(state, query) {
  const q = String(query ?? '').trim().toLocaleLowerCase();
  if (!q) return null;
  const cents = parseAmount(q);
  const out = new Set();
  for (const r of searchIndex(state)) {
    if ((cents && r.amount === cents) || r.text.includes(q)) out.add(r.key);
  }
  return out;
}
