// Settings → Quick spends: the chips at the top of the Spend sheet, six at most. One sheet
// with two views, as the goal sheet has: the list (tap one to edit it, arrows to reorder, Add)
// and the form (name, amount, category; Remove when editing).
import { h, newId, icon } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, field, row, sectionTitle, formButtons, closeButton, refuseAmount } from '../ui.js';
import { menuButton } from '../menu.js';
import { swapText, MS } from '../motion.js';
import { parseAmount, toInput, formatMoney } from '../logic/money.js';
import { defaultCategory, pickerOptions } from '../logic/categories.js';
import { addPreset, updatePreset, deletePreset, movePreset, canAddPreset, MAX_PRESETS } from '../logic/actions.js';

const noun = (type) => (type === 'in' ? 'quick income' : 'quick spend');

/** Remove with Undo; Undo puts it back in its old place. */
function removePreset(preset) {
  const at = app.state.presets.findIndex((p) => p.id === preset.id);
  if (at < 0) return;
  app.commit(deletePreset(app.state, preset.id));
  app.toast(`Removed ${preset.name}.`, {
    kind: 'undo',
    action: {
      label: 'Undo',
      run: () => {
        const s = app.state;
        if (s.presets.some((p) => p.id === preset.id) || !canAddPreset(s, preset.type)) return;
        const presets = [...s.presets];
        presets.splice(Math.min(at, presets.length), 0, preset);
        app.commit({ ...s, presets });
      },
    },
  });
}

export function openQuickSpends() {
  openSheet({
    title: 'Quick spends',
    build(body, sheet) {
      function rows(type) {
        const list = app.state.presets.filter((p) => p.type === type);
        return list.map((p, i) =>
          h(
            'div.preset-row',
            row(p.name, formatMoney(p.amount, { sign: type === 'in' ? 'in' : 'none' }), { onclick: () => form(p, type), label: `Edit ${p.name}` }),
            h('button.icon-btn', { type: 'button', disabled: i === 0, aria: { label: `Move ${p.name} up` }, onclick: () => move(p, -1) }, icon('chevron', 'icon up')),
            h('button.icon-btn', { type: 'button', disabled: i === list.length - 1, aria: { label: `Move ${p.name} down` }, onclick: () => move(p, 1) }, icon('chevron', 'icon down')),
          ),
        );
      }
      function move(p, dir) {
        app.commit(movePreset(app.state, p.id, dir));
        list();
        body.querySelector(`[aria-label="Move ${CSS.escape(p.name)} ${dir < 0 ? 'up' : 'down'}"]:not(:disabled)`)?.focus();
      }

      function list() {
        sheet.setTitle('Quick spends');
        const spends = rows('out');
        const income = rows('in');
        body.replaceChildren(
          ...[
            spends.length ? h('div.rows', spends) : h('p.nothing', 'Spends you log often, as buttons at the top of the Spend sheet.'),
            canAddPreset(app.state, 'out')
              ? h('button.btn.secondary.wide.after-list', { type: 'button', onclick: () => form(null, 'out') }, 'Add quick spend')
              : h('p.nothing', `${MAX_PRESETS} is the most. Remove one to add another.`),
            income.length ? h('section.section', sectionTitle('Quick income'), h('div.rows', income)) : null,
          ].filter(Boolean),
        );
        closeButton(sheet);
      }

      function form(preset, type) {
        sheet.setTitle(preset ? `Edit ${noun(type)}` : `New ${noun(type)}`);
        const name = h('input', { type: 'text', maxLength: 80, autocomplete: 'off', autocapitalize: 'sentences', value: preset?.name ?? '' });
        const amount = amountInput({ value: preset ? toInput(preset.amount) : '' });
        const cats = menuButton({
          label: 'Category',
          options: pickerOptions(app.state, type, preset?.categoryId).map((c) => ({ value: c.id, label: c.name })),
          value: preset?.categoryId ?? defaultCategory(app.state, type),
          divideAfter: 6,
        });
        const error = h('p.form-error', { role: 'alert' });
        let saving = false;

        function save(e) {
          e.preventDefault();
          if (saving) return;
          const n = name.value.trim();
          if (!n) {
            error.textContent = 'Name it.';
            return name.focus();
          }
          const cents = parseAmount(amount.input.value);
          if (!cents) return refuseAmount(error, 'Enter an amount.', amount);
          if (!preset && !canAddPreset(app.state, type)) {
            error.textContent = `${MAX_PRESETS} is the most. Remove one first.`;
            return;
          }
          saving = true;
          const record = { id: preset?.id ?? newId('p'), name: n, type, amount: cents, categoryId: cats.value() };
          app.commit(preset ? updatePreset(app.state, record) : addPreset(app.state, record));
          const btn = sheet.dialog.querySelector('.sheet-foot .btn.primary');
          if (btn) swapText(btn, 'Saved');
          setTimeout(list, MS.swap);
        }

        const el = h(
          'form',
          { onsubmit: save, novalidate: true },
          h('div.fields', field('Name', name)),
          amount.el,
          h('div.fields.flush', field('Category', cats.el)),
          error,
          preset
            ? h('div.sheet-links', h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); removePreset(preset); } }, `Remove ${noun(type)}`))
            : null,
        );
        body.replaceChildren(el);
        formButtons(sheet, el, preset ? 'Save' : 'Add', { cancelLabel: 'Back', onCancel: list });
        (preset ? amount.input : name).focus({ preventScroll: true });
      }

      list();
    },
  });
}
