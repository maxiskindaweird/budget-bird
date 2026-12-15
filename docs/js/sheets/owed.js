// Money owed (FEATURES-2.md §6): one item's sheet (pay back all or part, edit, delete) and
// "I owe someone". Paying back to you raises the balance with the income flight but is never
// income; paying what you owe is spending in its category, without the bird's check.
import { h, newId } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, field, formButtons, refuseAmount, savedAndClose, row } from '../ui.js';
import { menuButton } from '../menu.js';
import { parseAmount, toInput, formatMoney } from '../logic/money.js';
import { pickerOptions, defaultCategory, categoryName } from '../logic/categories.js';
import { formatShort } from '../logic/dates.js';
import { owedRemaining, owedPaid, owedLabel, payOwed, addOwe, updateOwed, deleteOwed, restoreOwed, PERSON_MAX } from '../logic/owed.js';

const find = (id) => (app.state.owed ?? []).find((o) => o.id === id);

export function deleteOwedWithUndo(item) {
  const label = owedLabel(app.state, item);
  const { state, removed } = deleteOwed(app.state, item.id);
  if (!removed) return;
  app.commit(state);
  app.toast(`Deleted ${label}.`, { kind: 'undo', action: { label: 'Undo', run: () => app.commit(restoreOwed(app.state, removed), { fresh: [item.id] }) } });
}

/** One owed item: how much is left, then pay back all of it (the amount starts full) or part. */
export function openOwedItem(id) {
  const item = find(id);
  if (!item) return;
  const toYou = item.dir === 'in';
  openSheet({
    title: owedLabel(app.state, item),
    build(body, sheet) {
      const left = owedRemaining(app.state, item);
      const paid = owedPaid(app.state, item);
      const spend = item.entryId ? app.state.entries.find((e) => e.id === item.entryId) : null;
      const amount = amountInput({ value: toInput(left), label: toYou ? 'Amount paid back' : 'Amount you paid' });
      const error = h('p.form-error', { role: 'alert' });
      function save(e) {
        e.preventDefault();
        const cents = parseAmount(amount.input.value);
        if (!cents) return refuseAmount(error, 'Enter an amount.', amount);
        const plan = payOwed(app.state, item.id, cents, { id: newId('e'), date: app.today, createdAt: Date.now() });
        if (!plan.ok) return refuseAmount(error, plan.reason, amount);
        savedAndClose(sheet, toYou ? 'Repaid' : 'Paid');
        app.commit(plan.state, { fresh: [plan.entry.id, item.id], sound: plan.entry.type, fly: plan.entry.type });
      }
      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        h(
          'div.rows',
          row(toYou ? 'Still owes you' : 'You still owe', formatMoney(left)),
          paid ? row('Paid back so far', formatMoney(paid)) : null,
          spend ? row('For', `${spend.name}, ${formatShort(spend.date, app.today)}`) : row('Since', formatShort(item.date, app.today)),
          !toYou ? row('Category', categoryName(item.categoryId, app.state)) : null,
        ),
        h('p.form-note', toYou ? 'Pay back all of it, or change the amount for part. The rest stays owed.' : 'Paying logs spending in this category.'),
        amount.el,
        error,
        h(
          'div.sheet-links',
          h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); openOwedForm({ item }); } }, 'Edit'),
          h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); deleteOwedWithUndo(item); } }, 'Delete'),
        ),
      );
      body.append(form);
      formButtons(sheet, form, toYou ? 'Mark repaid' : 'Mark paid');
    },
  });
}

/** "I owe someone" (new), or edit an item: the person, the amount and, for what you owe, the
 *  category. What a split spend left owed changes by editing the spend. */
export function openOwedForm({ item = null } = {}) {
  const owe = !item || item.dir === 'out';
  openSheet({
    title: item ? 'Edit' : 'I owe someone',
    build(body, sheet) {
      const person = h('input', { type: 'text', maxLength: PERSON_MAX, autocomplete: 'off', autocapitalize: 'words', value: item?.person ?? '', autofocus: !item });
      const fromSplit = Boolean(item?.entryId);
      const amount = fromSplit ? null : amountInput({ value: item ? toInput(item.amount) : '' });
      const pick = item?.categoryId ?? defaultCategory(app.state, 'out');
      const cats = owe
        ? menuButton({ label: 'Category', options: pickerOptions(app.state, 'out', pick).map((c) => ({ value: c.id, label: c.name })), value: pick, divideAfter: 6 })
        : null;
      const error = h('p.form-error', { role: 'alert' });
      function save(e) {
        e.preventDefault();
        const cents = amount ? parseAmount(amount.input.value) : item.amount;
        if (!cents) return refuseAmount(error, 'Enter an amount.', amount);
        const made = item
          ? updateOwed(app.state, { ...item, person: person.value, amount: cents, categoryId: cats?.value() })
          : addOwe(app.state, { id: newId('o'), person: person.value, amount: cents, categoryId: cats.value(), date: app.today, createdAt: Date.now() });
        if (!made.ok) {
          error.textContent = made.reason;
          return (made.reason.includes('who') ? person : amount?.input ?? person).focus();
        }
        savedAndClose(sheet);
        app.commit(made.state, { fresh: item ? [] : [made.state.owed.at(-1).id] });
      }
      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        h('div.fields.flush', field(owe ? 'Who do you owe?' : 'Who owes you?', person)),
        amount?.el,
        cats ? h('div.fields.flush', field('Category', cats.el)) : null,
        fromSplit ? h('p.form-note', 'To change the amount, edit the spend it came from.') : null,
        error,
      );
      body.append(form);
      formButtons(sheet, form, item ? 'Save' : 'Add');
    },
  });
}

app.open.owedItem = openOwedItem;
app.open.owe = () => openOwedForm();
