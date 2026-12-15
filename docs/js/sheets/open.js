// Where a tapped row or suggestion leads. Importing this registers every sheet on app.open.
import { app } from '../ctx.js';
import { openEntrySheet } from './entry.js';
import { openMoveSheet } from './move.js';
import './goal.js';
import './bill.js';
import './limit.js';

/** A feed row: entries open their edit sheet; goal moves open the move sheet. */
export function openItem(item) {
  if (item.kind === 'entry') return openEntrySheet({ entry: item.ref });
  return openMoveSheet(item.ref);
}

app.open.suggestion = (action) => {
  if (action.kind === 'bill') return app.open.bill(action.id);
  if (action.kind === 'goal') return app.open.goalMoney(action.id);
  if (action.kind === 'budget') return app.open.limit(action.id);
  if (action.kind === 'backup') return app.open.backup ? app.open.backup() : app.go('settings');
};
