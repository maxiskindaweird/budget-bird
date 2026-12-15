// Bills: the bill sheet (next due date, Mark as paid, Skip) and the bill form.
import { h, newId } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { menuButton } from '../menu.js';
import { amountInput, field, radioChips, row, formButtons, refuseAmount, savedAndClose } from '../ui.js';
import { swapText, MS } from '../motion.js';
import { parseAmount, toInput, formatMoney } from '../logic/money.js';
import { formatShort, isValidDate } from '../logic/dates.js';
import { pickerOptions, categoryName, defaultCategory, isCategory } from '../logic/categories.js';
import { FREQUENCIES, billStatus, frequencyLabel, markPaid, skipDue } from '../logic/bills.js';
import { addBill, updateBill, deleteBill, deleteEntry } from '../logic/actions.js';

const billById = (id) => app.state.bills.find((b) => b.id === id);

/** "15 Dec", or Overdue in bold. */
export function dueFigure(status) {
  return status.overdue ? h('strong.row-figure', 'Overdue') : h('span.row-figure', formatShort(status.due, app.today));
}

export function openBillSheet(billId) {
  if (!billById(billId)) return;
  openSheet({
    title: billById(billId).name,
    build(body, sheet) {
      function show() {
        const bill = billById(billId);
        if (!bill) return sheet.close();
        sheet.setTitle(bill.name);
        const st = billStatus(app.state, bill, app.today);
        const due = st.overdue ? h('strong.row-figure', `Overdue, ${formatShort(st.due, app.today)}`) : h('span.row-figure', formatShort(st.due, app.today));
        body.replaceChildren(
          h(
            'div.rows',
            row('Due', due),
            row('Amount', formatMoney(bill.amount)),
            row('Repeats', frequencyLabel(bill.every)),
            row('Category', categoryName(bill.categoryId, app.state)),
          ),
          h(
            'div.sheet-links',
            h('button.text-btn', { type: 'button', onclick: () => skip(bill, st.due) }, 'Skip this one'),
            h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); openBillForm({ bill }); } }, 'Edit bill'),
            h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); remove(bill); } }, 'Delete bill'),
          ),
        );
        // The main action sits in the footer, on the right, as in every sheet.
        sheet.setFoot(
          h('button.btn.secondary', { type: 'button', onclick: () => sheet.close() }, 'Close'),
          h('button.btn.primary', { type: 'button', onclick: (e) => pay(bill, st.due, e.currentTarget) }, 'Mark as paid'),
        );
      }

      function pay(bill, dueDate, button) {
        const id = newId('e');
        const next = markPaid(app.state, bill.id, dueDate, { id, date: app.today, createdAt: Date.now() });
        if (next === app.state) return;
        // "Mark as paid" says "Paid" as the sheet goes; the toast's check draws itself.
        swapText(button, 'Paid');
        sheet.close({ delay: MS.swap });
        app.commit(next, { fresh: [id], sound: 'out', fly: 'out' });
        app.toast(`Paid ${bill.name}, ${formatShort(dueDate, app.today)}.`, {
          kind: 'undo',
          check: true,
          action: { label: 'Undo', run: () => app.commit(deleteEntry(app.state, id)) },
        });
      }

      function skip(bill, dueDate) {
        app.commit(skipDue(app.state, bill.id, dueDate));
        sheet.close();
        app.toast(`Skipped ${bill.name}, ${formatShort(dueDate, app.today)}.`, {
          kind: 'undo',
          action: {
            label: 'Undo',
            run: () => {
              const b = billById(bill.id);
              if (b) app.commit(updateBill(app.state, { id: b.id, skipped: b.skipped.filter((d) => d !== dueDate) }));
            },
          },
        });
      }

      show();
    },
  });
}

function remove(bill) {
  app.commit(deleteBill(app.state, bill.id));
  app.toast(`Deleted ${bill.name}.`, {
    kind: 'undo',
    action: { label: 'Undo', run: () => !billById(bill.id) && app.commit(addBill(app.state, bill)) },
  });
}

/** New bill, or edit one. */
export function openBillForm({ bill = null } = {}) {
  openSheet({
    title: bill ? 'Edit bill' : 'New bill',
    build(body, sheet) {
      const name = h('input', { type: 'text', maxLength: 80, autocomplete: 'off', autocapitalize: 'sentences', value: bill?.name ?? '', autofocus: !bill });
      const amount = amountInput({ value: bill ? toInput(bill.amount) : '' });
      const pick = bill?.categoryId ?? (isCategory(app.state, 'phone', 'out') ? 'phone' : defaultCategory(app.state, 'out'));
      // The same Category menu as the Spend sheet: your six most-used categories first.
      const options = pickerOptions(app.state, 'out', pick);
      const cats = menuButton({
        label: 'Category',
        options: options.map((c) => ({ value: c.id, label: c.name })),
        value: pick,
        divideAfter: Math.min(6, options.length - 1),
      });
      const start = h('input', { type: 'date', value: bill?.start ?? app.today });
      const freqOptions = FREQUENCIES.map((f) => ({ id: f.id, name: f.label }));
      const current = bill ? FREQUENCIES.find((f) => f.unit === bill.every.unit && f.n === bill.every.n)?.id : 'month-1';
      const freq = radioChips(newId('bf'), freqOptions, current ?? 'month-1', 'Repeats');
      const error = h('p.form-error', { role: 'alert' });

      function save(e) {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) {
          error.textContent = 'Name the bill.';
          return name.focus();
        }
        const cents = parseAmount(amount.input.value);
        if (!cents) return refuseAmount(error, 'Enter an amount.', amount);
        if (!isValidDate(start.value)) {
          error.textContent = 'Pick the first due date.';
          return start.focus();
        }
        const f = FREQUENCIES.find((x) => x.id === freq.value());
        const record = { id: bill?.id ?? newId('b'), name: n, amount: cents, categoryId: cats.value(), start: start.value, every: { unit: f.unit, n: f.n } };
        if (bill && (bill.start !== record.start || bill.every.unit !== f.unit || bill.every.n !== f.n)) record.skipped = [];
        savedAndClose(sheet);
        app.commit(bill ? updateBill(app.state, record) : addBill(app.state, record), { fresh: bill ? [] : [record.id] });
      }

      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        h('div.fields', field('Name', name)),
        amount.el,
        h('div.fields.flush', field('Category', cats.el), field('First due', start)),
        h('div.field.stack', h('span.field-label', 'Repeats'), freq.el),
        error,
      );
      body.append(form);
      formButtons(sheet, form, bill ? 'Save' : 'Add bill');
    },
  });
}

app.open.bill = openBillSheet;
