// Home fits on one screen: what's free to spend (tap it, or the eye, to hide every amount), the
// total (tap it to fix the balance; a chevron says so) and what's in goals, the This month meter,
// then up to four small figures and the two goals closest to done (Max approved the mock,
// 2026-12-16). The figures put first, in bold, anything that needs action now (goals short, a bill
// due within 3 days, a limit at 80%, a backup due), then what's spent today, the next bill, money
// owed and the logging streak. Each opens where it's dealt with. Settings is the gear at the top
// right. Spend and Income sit in the dock just above the tabs, Spend on the right, where a thumb
// rests (Max, 2026-12-15).
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { countTo } from '../motion.js';
import { row, sectionTitle, monthMeter, barRow } from '../ui.js';
import { totals, periodTotals, goalSaved } from '../logic/ledger.js';
import { formatMoney, divFloor, amountsHidden } from '../logic/money.js';
import { needsAttention, ATTENTION_MAX } from '../logic/suggest.js';
import { monthMeter as meterFor } from '../logic/meter.js';
import { backupReminder } from '../logic/reminders.js';
import { owedSummary } from '../logic/owed.js';
import { billsByDue } from '../logic/bills.js';
import { loggingStreak } from '../logic/habits.js';
import { diffDays } from '../logic/dates.js';
import { showView } from './insights.js';
import { entryPair } from '../sheets/entry.js';
import { openFixBalance } from '../sheets/fix.js';

const money = (c) => formatMoney(c);
const wholeMoney = (c) => formatMoney(c, { whole: true });

/**
 * Available to spend never clips, whatever the currency or the size of the sum. Wider than the
 * column, it drops the cents; still wider, it is drawn smaller from the left (a still scale, so
 * the type stays at the hero size). Checked whenever the figure's width changes, counts included.
 * The button's label always carries the exact figure.
 */
function fitHero(value, cents) {
  let whole = false;
  const ro = new ResizeObserver(() => fit());
  const fit = () => {
    if (!value.isConnected) return ro.disconnect(); // a redraw replaced it
    const room = value.closest('.hero')?.clientWidth;
    if (!room) return;
    // Its width unscaled, to the fraction of a pixel (offsetWidth rounds).
    const scaled = Number(/scale\(([\d.]+)\)/.exec(value.style.transform)?.[1] ?? 1);
    const need = value.getBoundingClientRect().width / scaled;
    if (need > room && !whole) {
      whole = true;
      countTo(value, 'home:available', cents, wholeMoney);
      return; // the new text resizes the figure, and this runs again
    }
    // Rounded down, so it never ends a fraction of a pixel past the column.
    value.style.transform = need > room ? `scale(${Math.floor((room / need) * 1e4) / 1e4})` : '';
  };
  ro.observe(value);
}

/** Two small figures side by side: a dim label above each value. */
function figure(label, value) {
  return h('div.figure', h('dt.figure-label', label), value);
}

/** The This month meter (how much of the limits is used, and what's left a day), or with no
 *  limits, what's been spent and a "Set a limit" button. */
function thisMonth(state) {
  const m = meterFor(state, Date.now());
  if (!m) {
    const count = h('span');
    countTo(count, 'home:spent', periodTotals(state.entries, app.bm).spending, money);
    const set = h('button.text-btn', { type: 'button', onclick: () => app.go('budgets') }, 'Set a limit');
    return h('section.section', sectionTitle('This month', set), h('div.rows', row('Spent', h('span.row-figure', count))));
  }
  return h('section.section', monthMeter(m, 'home:month', () => app.go('budgets')));
}

/** When a bill is due, as a figure's label, so the value is the bill's name alone. */
function dueWords(days, overdue) {
  if (overdue) return 'Bill overdue';
  return days === 0 ? 'Bill due today' : days === 1 ? 'Bill due tomorrow' : `Bill due in ${days} days`;
}

/** One small figure that opens where it's dealt with: a dim label over its value, and a dim
 *  chevron, like Total. Bold when it needs action now. value: text, or a node that counts. */
function glance(label, value, onclick, { urgent = false, name = label } = {}) {
  const shown = h(urgent ? 'strong' : 'span', value);
  return h(
    'div.figure.glance',
    { class: urgent ? 'urgent' : '' },
    h('dt.figure-label', label),
    h('dd.figure-value', h('button.glance-btn', { type: 'button', aria: { label: name }, onclick }, shown, icon('chevron', 'icon figure-chevron'))),
  );
}

/** Up to four figures: what needs action now first (two at most, the backup last), then what's
 *  spent today, the next bill, money owed, and the days logged in a row. */
function glances(state) {
  const hidden = amountsHidden();
  const urgent = needsAttention(state, app.today).map((it) => {
    if (it.kind === 'short') return glance('Goals short by', money(it.short), () => app.go('goals'), { urgent: true, name: `Goals hold ${hidden ? 'more' : money(it.short) + ' more'} than you have` });
    if (it.kind === 'bill') return { bill: it.id, el: glance(dueWords(it.days, it.overdue), it.name, () => app.open.bill?.(it.id), { urgent: true, name: `${dueWords(it.days, it.overdue)}: ${it.name}` }) };
    const fig = it.level === 'over' ? 'Over limit' : `${divFloor(it.spent * 100, it.limit)}% used`;
    return glance(it.name, fig, () => app.go('budgets'), { urgent: true, name: `${it.name}, ${fig}` });
  });
  const reminder = backupReminder(state, app.today);
  if (reminder) {
    const when = reminder.days === null ? 'Never' : `${reminder.days} days ago`;
    urgent.push(glance('Last backup', when, () => app.open.backup?.(), { urgent: true, name: `Back up your data. ${reminder.days === null ? 'Never backed up' : `Last backup ${when}`}` }));
  }
  const first = urgent.slice(0, ATTENTION_MAX);
  const out = first.map((u) => u.el ?? u);

  const today = h('span');
  countTo(today, 'home:today', periodTotals(state.entries, { start: app.today, end: app.today }).spending, money);
  out.push(glance('Spent today', today, () => app.go('activity'), { name: 'Spent today. Open Activity' }));

  const next = billsByDue(state, app.today)[0];
  if (next && !first.some((u) => u.bill === next.bill.id)) {
    const when = dueWords(diffDays(app.today, next.due), next.overdue);
    out.push(glance(when, next.bill.name, () => app.open.bill?.(next.bill.id), { name: `${when}: ${next.bill.name}` }));
  }

  const { toYouTotal, youOweTotal } = owedSummary(state);
  if (toYouTotal || youOweTotal) {
    const label = toYouTotal ? 'Owed to you' : 'You owe';
    const amount = h('span');
    countTo(amount, 'home:owed', toYouTotal || youOweTotal, money);
    out.push(glance(label, amount, () => app.go('owed', { push: true }), { name: `${label}. Open Money owed` }));
  }

  const streak = loggingStreak(state, app.today).current;
  if (streak > 1) {
    out.push(glance('Streak', `${streak} days in a row`, () => { showView('habits'); app.go('insights'); }, { name: `Logged ${streak} days in a row. Open Habits` }));
  }
  return h('dl.glances', out.slice(0, 4));
}

/** The two goals closest to done, still to reach first; a tap opens the goal. */
function goalsSection(state) {
  if (!state.goals.length) return null;
  const goals = state.goals
    .map((g) => ({ g, f: Math.min(1, goalSaved(state, g.id) / g.target) }))
    .sort((a, b) => (a.f >= 1) - (b.f >= 1) || b.f - a.f)
    .slice(0, 2);
  return h(
    'section.section',
    sectionTitle('Goals'),
    h('div.rows', goals.map(({ g, f }) => barRow(g.name, `${Math.floor(f * 100)}%`, f, `home-goal:${g.id}`, { kind: 'goal', onclick: () => app.open.goal?.(g.id) }))),
  );
}

export function render(root) {
  const state = app.state;
  const t = totals(state);

  const hidden = amountsHidden();
  // The balance is a button: a tap hides every amount on every page, or shows them again.
  const available = h('span.hero-value');
  countTo(available, 'home:available', t.available, money);
  fitHero(available, t.available);
  const toggle = () => {
    app.toggleAmounts();
    if (amountsHidden()) app.toast('Amounts hidden. Tap the figure to show them.');
  };
  const hero = h(
    'button.hero-figure',
    {
      type: 'button',
      class: t.available < 0 ? 'out' : '',
      aria: { pressed: String(hidden), label: `Available to spend ${hidden ? 'hidden' : money(t.available)}. Hide amounts` },
      onclick: toggle,
    },
    available,
  );
  // An eye beside the label says the figure can be hidden (Max, 2026-12-15); with a line through
  // it while amounts are hidden. A tap on it does what a tap on the figure does; for screen
  // readers the figure is the one button.
  const eye = h('span.hero-eye', { aria: { hidden: 'true' }, onclick: toggle }, icon(hidden ? 'eye-off' : 'eye', 'icon'));
  const label = h('p.hero-label', 'Available to spend', eye);
  // The Total is a button too: a tap opens Fix my balance, and a dim chevron says it opens.
  const totalValue = h('span');
  countTo(totalValue, 'home:total', t.total, money);
  const total = h(
    'dd.figure-value',
    h('button.figure-btn', { type: 'button', aria: { label: `Total ${hidden ? 'hidden' : money(t.total)}. Fix my balance` }, onclick: openFixBalance }, totalValue, icon('chevron', 'icon figure-chevron')),
  );
  const reserved = h('dd.figure-value.reserved');
  countTo(reserved, 'home:reserved', t.reserved, money);

  root.replaceChildren();
  append(
    root,
    h('div.hero', label, hero),
    h('dl.figures', figure('Total', total), figure('In goals', reserved)),
    thisMonth(state),
    glances(state),
    goalsSection(state),
  );
  app.setDock(entryPair());
}
