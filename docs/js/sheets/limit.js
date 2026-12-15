// Set, change or remove a category's budget limit (one standing amount per category).
import { h } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, row, formButtons, refuseAmount, savedAndClose } from '../ui.js';
import { parseAmount, toInput, formatMoney } from '../logic/money.js';
import { categoryName } from '../logic/categories.js';
import { spentByCategory } from '../logic/ledger.js';
import { setBudget } from '../logic/actions.js';

/** Remove a limit, with Undo: it puts the same amount back (unless a new limit was set since). */
function removeWithUndo(categoryId, limit) {
  app.commit(setBudget(app.state, categoryId, 0));
  app.toast(`Removed the ${categoryName(categoryId, app.state)} limit.`, {
    kind: 'undo',
    action: {
      label: 'Undo',
      run: () => !app.state.budgets.some((b) => b.categoryId === categoryId) && app.commit(setBudget(app.state, categoryId, limit)),
    },
  });
}

export function openLimitSheet(categoryId) {
  const current = app.state.budgets.find((b) => b.categoryId === categoryId);
  const spent = spentByCategory(app.state.entries, app.bm)[categoryId] || 0;
  openSheet({
    title: `${categoryName(categoryId, app.state)} limit`,
    build(body, sheet) {
      const amount = amountInput({ value: current ? toInput(current.limit) : '', autofocus: !current, label: 'Limit' });
      const error = h('p.form-error', { role: 'alert' });
      function save(e) {
        e.preventDefault();
        const cents = parseAmount(amount.input.value);
        if (!cents) return refuseAmount(error, 'Enter a limit.', amount);
        savedAndClose(sheet);
        app.commit(setBudget(app.state, categoryId, cents));
      }
      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        amount.el,
        h('div.rows.flush', row('Spent this month', formatMoney(spent))),
        error,
        current
          ? h('div.sheet-links', h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); removeWithUndo(categoryId, current.limit); } }, 'Remove limit'))
          : null,
      );
      body.append(form);
      formButtons(sheet, form, current ? 'Save' : 'Set limit');
    },
  });
}

app.open.limit = openLimitSheet;
