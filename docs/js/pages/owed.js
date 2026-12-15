// Money owed (FEATURES-2.md §6): two one-line lists, "Owed to you" and "You owe". A row opens
// its sheet: pay back all or part, edit, or delete. "I owe someone" and Done sit above the tab
// bar. Owed money is never part of Total or Available to spend.
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { row, sectionTitle, emptyBird, summary } from '../ui.js';
import { formatMoney } from '../logic/money.js';
import { owedSummary, owedLabel } from '../logic/owed.js';
import { openOwedItem, openOwedForm } from '../sheets/owed.js';

/** The row that opens this page, in Settings and at the end of Activity: what's owed, net. */
export function owedLink(state) {
  const { toYouTotal, youOweTotal } = owedSummary(state);
  const net = toYouTotal || youOweTotal ? formatMoney(toYouTotal - youOweTotal, { compact: true, sign: 'auto' }) : 'None';
  return row('Money owed', h('span.row-end', h('span.row-figure.dim', net), icon('chevron', 'icon dim')), {
    onclick: () => app.go('owed', { push: true }),
    label: 'Money owed',
  });
}

function list(title, rows) {
  if (!rows.length) return null;
  return h(
    'section.section',
    sectionTitle(title),
    h(
      'div.rows',
      rows.map(({ item, left }) => row(owedLabel(app.state, item), formatMoney(left), { flip: item.id, onclick: () => openOwedItem(item.id) })),
    ),
  );
}

export function render(root) {
  const s = owedSummary(app.state);
  root.replaceChildren();
  const none = !s.toYou.length && !s.youOwe.length;
  append(
    root,
    // Nothing owed either way: the bird says so, without two rows of zeros above it (Max, 2026-12-15).
    none
      ? null
      : summary({
          label: 'Not part of your balance',
          rows: [row('Owed to you', formatMoney(s.toYouTotal)), row('You owe', formatMoney(s.youOweTotal))],
        }),
    none ? emptyBird('Nobody owes you money, and you don’t owe anyone.') : null,
    list('Owed to you', s.toYou),
    list('You owe', s.youOwe),
  );
  app.setDock(
    h(
      'div.dock-pair',
      h('button.btn.secondary', { type: 'button', onclick: () => openOwedForm() }, 'I owe someone'),
      h('button.btn.primary', { type: 'button', onclick: () => app.leaveSettings() }, 'Done'),
    ),
  );
}
