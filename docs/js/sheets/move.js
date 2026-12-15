// A goal move tapped in Activity: what moved, and (for a manual move) delete it.
import { h } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { row, closeButton } from '../ui.js';
import { formatMoney } from '../logic/money.js';
import { formatShort } from '../logic/dates.js';
import { totals } from '../logic/ledger.js';

/** Delete a manual goal move, with Undo. Returns why not, if it can't be deleted. */
export function deleteMoveWithUndo(move) {
  const next = { ...app.state, goalMoves: app.state.goalMoves.filter((m) => m.id !== move.id) };
  // Undoing a withdrawal reserves the money again; it must still be there to reserve.
  if (totals(next).available < 0 && totals(app.state).available >= 0) return 'That money has been spent, so it can’t go back into the goal.';
  app.commit(next);
  app.toast('Deleted the goal move.', {
    kind: 'undo',
    action: { label: 'Undo', run: () => app.state.goals.some((g) => g.id === move.goalId) && app.commit({ ...app.state, goalMoves: [...app.state.goalMoves, move] }, { fresh: [move.id] }) },
  });
  return null;
}

export function openMoveSheet(move) {
  const goal = app.state.goals.find((g) => g.id === move.goalId);
  const income = move.entryId ? app.state.entries.find((e) => e.id === move.entryId) : null;
  openSheet({
    title: `${move.amount > 0 ? 'To' : 'From'} ${goal?.name ?? 'goal'}`,
    build(body, sheet) {
      const error = h('p.form-error', { role: 'alert' });
      const rows = [row('Amount', formatMoney(Math.abs(move.amount))), row('Date', formatShort(move.date, app.today))];
      if (income) rows.push(row('Automatic saving', `${move.percent}% of ${income.name}`));
      function remove() {
        const before = app.state;
        const why = deleteMoveWithUndo(move);
        if (why) error.textContent = why;
        else if (app.state !== before) sheet.close();
      }
      body.append(
        h('div.rows', rows),
        error,
        h(
          'div.sheet-links',
          goal ? h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); app.open.goal(goal.id); } }, `Open ${goal.name}`) : null,
          income ? null : h('button.text-btn', { type: 'button', onclick: remove }, 'Delete goal move'),
        ),
      );
      closeButton(sheet);
    },
  });
}
