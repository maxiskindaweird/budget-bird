// The activity feed: entries and goal moves, newest first, as one-line rows.
// Goal moves are neutral (no minus sign, no money colour): goal money never looks like spending.
import { formatMoney } from './logic/money.js';
import { categoryName, ADJUST } from './logic/categories.js';
import { app } from './ctx.js';

export function feedItems(state) {
  const goals = new Map(state.goals.map((g) => [g.id, g.name]));
  const items = [];
  for (const e of state.entries) {
    items.push({
      key: e.id,
      kind: 'entry',
      type: e.type,
      date: e.date,
      at: e.createdAt,
      name: e.name,
      categoryId: e.categoryId,
      figure: formatMoney(e.amount, { sign: e.type === 'in' ? 'in' : 'out' }),
      // A balance fix reads in the text colour: it isn't money in or out, only a correction.
      cls: e.categoryId === ADJUST ? '' : e.type === 'in' ? 'in' : 'out',
      ref: e,
    });
  }
  for (const m of state.goalMoves) {
    const goal = goals.get(m.goalId) ?? 'Goal';
    items.push({
      key: m.id,
      kind: 'move',
      type: 'goal',
      date: m.date,
      at: m.createdAt,
      name: m.amount > 0 ? `To ${goal}` : `From ${goal}`,
      categoryId: null,
      figure: formatMoney(Math.abs(m.amount)),
      cls: '',
      ref: m,
    });
  }
  return items.sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
}

export const entryLabel = (e) => `${e.name}, ${categoryName(e.categoryId, app.state)}`;
