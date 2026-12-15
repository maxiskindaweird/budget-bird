// Fix my balance (FEATURES-2.md §9): tap Total on Home. The amount starts as the app's total;
// saving a different one adds a single Balance adjustment (+ or −) that never counts as income,
// spending, a limit or a streak. No flight: it's a correction, not money moving. The same total
// closes without saving anything.
import { h, newId } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, formButtons, refuseAmount, savedAndClose } from '../ui.js';
import { parseAmount, toInput } from '../logic/money.js';
import { totals } from '../logic/ledger.js';
import { fixBalance } from '../logic/actions.js';

export function openFixBalance() {
  openSheet({
    title: 'Fix my balance',
    build(body, sheet) {
      const total = totals(app.state).total;
      const amount = amountInput({ value: total > 0 ? toInput(total) : '', label: 'Actual balance', autofocus: true });
      const error = h('p.form-error', { role: 'alert' });
      function save(e) {
        e.preventDefault();
        const typed = amount.input.value.trim();
        const cents = typed === '' ? 0 : parseAmount(typed);
        if (cents === null) return refuseAmount(error, 'Enter an amount.', amount);
        const plan = fixBalance(app.state, cents, { id: newId('e'), date: app.today, createdAt: Date.now() });
        if (!plan.ok) return refuseAmount(error, plan.reason, amount);
        if (!plan.entry) return sheet.close();
        savedAndClose(sheet, 'Fixed');
        app.commit(plan.state, { fresh: [plan.entry.id] });
      }
      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        h('p.sheet-text', 'How much do you actually have?'),
        amount.el,
        h('p.form-note', 'Budget Bird adds one balance adjustment for the difference. It isn’t income or spending.'),
        error,
      );
      body.append(form);
      formButtons(sheet, form, 'Save');
    },
  });
}

app.open.fixBalance = openFixBalance;
