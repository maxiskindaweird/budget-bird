// Budgets: the budget month's dates over the This month meter (or, with no limits, days left
// and what's been spent), then a limit row with a bar per category, then the bills (Max moved
// them here from Insights → Due on 2026-12-15: limits and bills are both money you plan for),
// then the categories without a limit. New bill and Set a limit sit under their lists, as New
// goal does, so neither is ever in the top quarter of the screen.
import { h, append } from '../dom.js';
import { app } from '../ctx.js';
import { countTo } from '../motion.js';
import { limitRow, row, sectionTitle, summary, monthMeter } from '../ui.js';
import { menuButton } from '../menu.js';
import { monthMeter as meterFor } from '../logic/meter.js';
import { spentByCategory, periodTotals } from '../logic/ledger.js';
import { budgetMonthLabel, daysLeft } from '../logic/budgetMonth.js';
import { formatMoney } from '../logic/money.js';
import { listCategories } from '../logic/categories.js';
import { openLimitSheet } from '../sheets/limit.js';
import { billsByDue } from '../logic/bills.js';
import { openBillSheet, openBillForm, dueFigure } from '../sheets/bill.js';

/** The bills, soonest first, with New bill under them. */
function billsSection(state) {
  const bills = billsByDue(state, app.today);
  const add = h('button.btn.secondary.wide', { type: 'button', onclick: () => openBillForm() }, 'New bill');
  return h(
    'section.section',
    sectionTitle('Bills'),
    h('div.rows', bills.length ? bills.map((b) => row(b.bill.name, dueFigure(b), { onclick: () => openBillSheet(b.bill.id) })) : row('No bills yet', '')),
    h('div.after-list', add),
  );
}

/** "Set a limit": a menu of the categories without one, which opens the limit sheet. */
function setLimit(open) {
  return menuButton({
    id: 'set-limit',
    label: 'Category',
    action: 'Set a limit',
    options: open.map((c) => ({ value: c.id, label: c.name })),
    // After the menu has shrunk back into its button, so focus can go to the sheet.
    onChange: (id) => requestAnimationFrame(() => openLimitSheet(id)),
  }).el;
}

export function render(root) {
  const state = app.state;
  const bm = app.bm;
  const spent = spentByCategory(state.entries, bm);
  const left = daysLeft(bm, app.today);
  const meter = meterFor(state, Date.now());
  const total = h('span.row-figure');
  countTo(total, 'budgets:spent', periodTotals(state.entries, bm).spending, (c) => formatMoney(c));

  const spending = listCategories(state, 'out');
  const limited = spending.filter((c) => state.budgets.some((b) => b.categoryId === c.id));
  const open = spending.filter((c) => !state.budgets.some((b) => b.categoryId === c.id));

  root.replaceChildren();
  append(
    root,
    meter
      ? h('div.summary', h('p.summary-label', budgetMonthLabel(bm)), monthMeter(meter, 'budgets:month'))
      : summary({
          label: budgetMonthLabel(bm),
          rows: [row('Days left', left === 1 ? 'Last day' : String(left)), row('Spent', total)],
        }),
    limited.length
      ? h(
          'section.section',
          sectionTitle('Limits'),
          h(
            'div.rows',
            limited.map((c) => {
              const b = state.budgets.find((x) => x.categoryId === c.id);
              return limitRow({ categoryId: c.id, spent: spent[c.id] || 0, limit: b.limit }, () => openLimitSheet(c.id));
            }),
          ),
        )
      : null,
    billsSection(state),
    open.length
      ? h(
          'section.section',
          sectionTitle(limited.length ? 'No limit' : 'Categories'),
          h(
            'div.rows',
            open.map((c) =>
              row(c.name, h('span.row-figure', formatMoney(spent[c.id] || 0, { compact: true })), {
                onclick: () => openLimitSheet(c.id),
                label: `${c.name}, ${formatMoney(spent[c.id] || 0)} spent, set a limit`,
              }),
            ),
          ),
          h('div.after-list', setLimit(open)),
        )
      : null,
  );
}
