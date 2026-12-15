// Goals: the goal sheet (progress, monthly suggestion, money in and out), and the goal form.
import { h, newId } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, barRow, field, row, formButtons, refuseAmount, savedAndClose, pairFigure } from '../ui.js';
import { parseAmount, toInput, formatMoney, divFloor } from '../logic/money.js';
import { formatShort, isValidDate } from '../logic/dates.js';
import { goalSaved, totals } from '../logic/ledger.js';
import { goalRemaining, maxIntoGoal, monthlySuggestion, moveIntoGoal, moveOutOfGoal } from '../logic/goals.js';
import { addGoal, updateGoal, deleteGoal } from '../logic/actions.js';

const goalById = (id) => app.state.goals.find((g) => g.id === id);

/** Progress row shared by the Goals page and the goal sheet: "HK$1,500 / 10,000" with its bar. */
export function goalRow(goal, onclick, label = goal.name) {
  const saved = goalSaved(app.state, goal.id);
  const figureNode = h('span.row-figure', pairFigure(`goal-figure:${goal.id}`, saved, goal.target));
  return barRow(label, null, saved / goal.target, `goal:${goal.id}`, { kind: 'goal', onclick, figureNode });
}

function deleteWithUndo(goal) {
  const before = app.state;
  const moves = before.goalMoves.filter((m) => m.goalId === goal.id);
  const rule = before.autoSave;
  const held = goalSaved(before, goal.id);
  app.commit(deleteGoal(before, goal.id));
  // Say where its money went: back into Available to spend.
  app.toast(held > 0 ? `Deleted ${goal.name}. ${formatMoney(held)} is back in Available to spend.` : `Deleted ${goal.name}.`, {
    kind: 'undo',
    action: {
      label: 'Undo',
      run: () => {
        const s = app.state;
        if (s.goals.some((g) => g.id === goal.id)) return;
        const entries = new Set(s.entries.map((e) => e.id));
        const back = moves.filter((m) => m.entryId === undefined || entries.has(m.entryId));
        const autoSave = rule.goalId === goal.id && s.autoSave.goalId === null ? rule : s.autoSave;
        app.commit({ ...s, goals: [...s.goals, goal], goalMoves: [...s.goalMoves, ...back], autoSave });
      },
    },
  });
}

/** The goal sheet. view: 'main' | 'in' | 'out'. */
export function openGoalSheet(goalId, view = 'main') {
  if (!goalById(goalId)) return;
  openSheet({
    title: goalById(goalId).name,
    build(body, sheet) {
      function show(v) {
        const goal = goalById(goalId);
        if (!goal) return sheet.close();
        body.replaceChildren();
        if (v === 'main') main(goal);
        else money(goal, v);
      }

      function main(goal) {
        sheet.setTitle(goal.name);
        const saved = goalSaved(app.state, goal.id);
        const rows = [
          goalRow(goal, undefined, 'Saved'),
          row('To go', formatMoney(goalRemaining(app.state, goal))),
          row('Progress', `${Math.min(100, divFloor(saved * 100, goal.target))}%`),
        ];
        if (goal.deadline) {
          rows.push(row('Deadline', formatShort(goal.deadline, app.today)));
          const plan = monthlySuggestion(app.state, goal, app.today);
          if (plan.perMonth) rows.push(row('Save each month', formatMoney(plan.perMonth, { compact: true })));
          else if (plan.late) rows.push(row('Save each month', h('strong.row-figure', 'Deadline passed')));
        }
        body.append(
          h('div.rows', rows),
          h(
            'div.sheet-links',
            h('button.text-btn', { type: 'button', onclick: () => show('out'), disabled: saved === 0 }, 'Take money out'),
            h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); openGoalForm({ goal }); } }, 'Edit goal'),
            h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); deleteWithUndo(goal); } }, 'Delete goal'),
          ),
        );
        // The main action sits in the footer, on the right, as in every sheet.
        sheet.setFoot(
          h('button.btn.secondary', { type: 'button', onclick: () => sheet.close() }, 'Close'),
          h('button.btn.primary', { type: 'button', onclick: () => show('in'), disabled: maxIntoGoal(app.state, goal.id) === 0 }, 'Put money in'),
        );
      }

      function money(goal, dir) {
        const into = dir === 'in';
        sheet.setTitle(into ? `Into ${goal.name}` : `Out of ${goal.name}`);
        const amount = amountInput({ autofocus: true });
        const error = h('p.form-error', { role: 'alert' });
        const limitRow = into
          ? row('Available to spend', formatMoney(totals(app.state).available))
          : row(`In ${goal.name}`, formatMoney(goalSaved(app.state, goal.id)));
        function save(e) {
          e.preventDefault();
          const cents = parseAmount(amount.input.value);
          const input = { id: newId('m'), goalId: goal.id, amount: cents ?? 0, date: app.today, createdAt: Date.now() };
          const res = into ? moveIntoGoal(app.state, input) : moveOutOfGoal(app.state, input);
          if (!res.ok) return refuseAmount(error, res.reason, amount);
          app.commit(res.state, { fresh: [input.id], sound: into ? 'in' : 'out', fly: into ? 'goal-in' : 'goal-out', goalId: goal.id });
          show('main');
        }
        const form = h('form', { onsubmit: save, novalidate: true }, amount.el, h('div.rows.flush', limitRow), error);
        body.append(form);
        formButtons(sheet, form, into ? 'Put in' : 'Take out', { cancelLabel: 'Back', onCancel: () => show('main') });
        if (into) {
          const plan = goal.deadline ? monthlySuggestion(app.state, goal, app.today) : null;
          const max = maxIntoGoal(app.state, goal.id);
          if (plan?.perMonth) amount.input.value = toInput(Math.min(plan.perMonth, max));
        }
      }

      show(view);
    },
  });
}

/** New goal, or edit one. */
export function openGoalForm({ goal = null } = {}) {
  openSheet({
    title: goal ? 'Edit goal' : 'New goal',
    build(body, sheet) {
      const name = h('input', { type: 'text', maxLength: 80, autocomplete: 'off', autocapitalize: 'sentences', value: goal?.name ?? '', autofocus: !goal });
      const target = amountInput({ value: goal ? toInput(goal.target) : '', label: 'Target' });
      const deadline = h('input', { type: 'date', value: goal?.deadline ?? '' });
      const clear = h('button.text-btn.dim', { type: 'button', onclick: () => { deadline.value = ''; sync(); } }, 'Clear');
      const sync = () => (clear.hidden = !deadline.value);
      deadline.addEventListener('input', sync);
      sync();
      const error = h('p.form-error', { role: 'alert' });

      function save(e) {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) {
          error.textContent = 'Name the goal.';
          return name.focus();
        }
        const cents = parseAmount(target.input.value);
        if (!cents) return refuseAmount(error, 'Enter a target.', target);
        if (deadline.value && !isValidDate(deadline.value)) {
          error.textContent = 'Pick a date.';
          return deadline.focus();
        }
        const record = { id: goal?.id ?? newId('g'), name: n, target: cents, deadline: deadline.value || null };
        savedAndClose(sheet);
        app.commit(goal ? updateGoal(app.state, record) : addGoal(app.state, record), { fresh: goal ? [] : [record.id] });
      }

      const deadlineField = field('Deadline', deadline);
      deadlineField.append(clear);
      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        h('div.fields', field('Name', name)),
        h('div.field-label.amount-label', 'Target'),
        target.el,
        h('div.fields.flush', deadlineField),
        error,
      );
      body.append(form);
      formButtons(sheet, form, goal ? 'Save' : 'Add goal');
    },
  });
}

app.open.goal = (id) => openGoalSheet(id);
app.open.goalMoney = (id) => openGoalSheet(id, maxIntoGoal(app.state, id) > 0 ? 'in' : 'main');
