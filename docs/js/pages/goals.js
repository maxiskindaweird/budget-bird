// Goals: a summary of the money set aside, the goal that's behind this month, each goal's
// progress, New goal under the list, and the automatic saving rule.
import { h, append } from '../dom.js';
import { app } from '../ctx.js';
import { countTo } from '../motion.js';
import { row, sectionTitle, emptyBird, summary } from '../ui.js';
import { totals } from '../logic/ledger.js';
import { goalRemaining } from '../logic/goals.js';
import { formatMoney } from '../logic/money.js';
import { setAutoSave } from '../logic/actions.js';
import { goalNudge } from '../logic/suggest.js';
import { goalRow, openGoalSheet, openGoalForm } from '../sheets/goal.js';

let ruleError = '';

function autoSaveCard(state) {
  const rule = state.autoSave;
  const error = h('p.form-error', { role: 'alert' }, ruleError);
  ruleError = '';
  const apply = (patch) => {
    const res = setAutoSave(app.state, patch);
    if (!res.ok) {
      ruleError = res.reason;
      return app.refresh();
    }
    app.commit(res.state);
  };

  const toggle = h('input.switch', { type: 'checkbox', role: 'switch', checked: rule.enabled, id: 'autosave-on' });
  toggle.addEventListener('change', () => apply({ enabled: toggle.checked }));

  const goal = h('select', { id: 'autosave-goal' });
  goal.append(h('option', { value: '', disabled: true }, state.goals.length ? 'Pick a goal' : 'No goals yet'));
  for (const g of state.goals) goal.append(h('option', { value: g.id }, g.name));
  goal.value = rule.goalId ?? '';
  goal.addEventListener('change', () => apply({ goalId: goal.value || null }));

  const percent = h('select', { id: 'autosave-percent' });
  const steps = [...new Set([1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, rule.percent])].sort((a, b) => a - b);
  for (const p of steps) percent.append(h('option', { value: String(p) }, `${p}% of each income`));
  percent.value = String(rule.percent);
  percent.addEventListener('change', () => apply({ percent: Number(percent.value) }));

  return h(
    'div.card.settings-card',
    h('div.field', h('label.wide', { htmlFor: 'autosave-on' }, 'Automatic saving'), toggle),
    h('div.field', h('label', { htmlFor: 'autosave-goal' }, 'Goal'), goal),
    h('div.field', h('label', { htmlFor: 'autosave-percent' }, 'Amount'), percent),
    error,
  );
}

/** One line for the goal that's behind this month, with a button to put the money in. */
function nudge(state) {
  const n = goalNudge(state, app.today);
  if (!n) return null;
  const amount = formatMoney(n.amount, { compact: true });
  const put = h('button.text-btn', { type: 'button', onclick: () => app.open.goalMoney?.(n.goalId), aria: { label: `Put money in ${n.name}` } }, 'Put money in');
  // "this month" comes before the name, so a long name is what gets cut short, never the when.
  return h('div.rows.nudge', h('div.row', h('span.row-name', { title: `${amount} this month for ${n.name}` }, `${amount} this month for ${n.name}`), put));
}

export function render(root) {
  const state = app.state;
  const reserved = h('p.summary-figure.reserved');
  countTo(reserved, 'goals:reserved', totals(state).reserved, (c) => formatMoney(c));
  const toGo = state.goals.reduce((a, g) => a + goalRemaining(state, g), 0);
  const putIn = state.goalMoves.filter((m) => m.amount > 0 && m.date >= app.bm.start && m.date <= app.bm.end).reduce((a, m) => a + m.amount, 0);
  const add = h('button.btn.secondary.wide', { type: 'button', onclick: () => openGoalForm() }, 'New goal');
  const nudgeRow = nudge(state);

  root.replaceChildren();
  append(
    root,
    summary({
      label: 'Reserved for goals',
      figure: reserved,
      rows: state.goals.length ? [row('Still to save', formatMoney(toGo)), row('Put in this month', formatMoney(putIn))] : [],
    }),
    nudgeRow ? h('section.section', nudgeRow) : null,
    h(
      'section.section',
      sectionTitle('Goals'),
      state.goals.length ? h('div.rows', state.goals.map((g) => goalRow(g, () => openGoalSheet(g.id)))) : emptyBird('No goals yet'),
      h('div.after-list', add),
    ),
    // Automatic saving needs a goal to save into, so it waits until there is one.
    state.goals.length ? h('section.section', autoSaveCard(state)) : null,
  );
}
