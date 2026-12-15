// Home fits on one screen: what's free to spend (tap it to hide every amount), the total
// (tap it to fix the balance; a chevron says so) and what's in goals, the This month meter,
// anything that needs action now (goals short, a bill, a budget, a backup), money owed to you,
// then Settings. Spend and Income sit in the dock just above the tabs, Spend on the right,
// where a thumb rests (Max, 2026-12-15).
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { countTo } from '../motion.js';
import { row, sectionTitle, monthMeter } from '../ui.js';
import { totals, periodTotals } from '../logic/ledger.js';
import { formatMoney, divFloor, amountsHidden } from '../logic/money.js';
import { needsAttention, ATTENTION_MAX } from '../logic/suggest.js';
import { monthMeter as meterFor } from '../logic/meter.js';
import { backupReminder } from '../logic/reminders.js';
import { owedSummary } from '../logic/owed.js';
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

function attentionRow(it) {
  if (it.kind === 'short') return row('Goals hold more than you have', h('strong.row-figure', money(it.short)), { onclick: () => app.go('goals'), label: `Goals hold ${money(it.short)} more than you have` });
  if (it.kind === 'bill') {
    const when = it.overdue
      ? h('strong.row-figure', 'Overdue')
      : h('span.row-figure', it.days === 0 ? 'Due today' : it.days === 1 ? 'Due tomorrow' : `Due in ${it.days} days`);
    return row(it.name, when, { onclick: () => app.open.bill?.(it.id) });
  }
  const fig = it.level === 'over' ? h('strong.row-figure', 'Over limit') : h('span.row-figure', `${divFloor(it.spent * 100, it.limit)}% used`);
  return row(it.name, fig, { onclick: () => app.go('budgets') });
}

/** Back up your data, with the days since the last backup; a tap starts the backup. */
function backupRow(reminder) {
  const when = reminder.days === null ? 'Never backed up' : `${reminder.days} days ago`;
  return row('Back up your data', h('span.row-figure', when), { onclick: () => app.open.backup?.(), label: `Back up your data. ${reminder.days === null ? 'Never backed up' : `Last backup ${when}`}` });
}

/** Only when something needs action: goals holding more than the total, a bill overdue or due
 *  within 3 days, a budget at 80%+, or a backup that's due. Two rows at most, the backup last. */
function attention(state) {
  const items = needsAttention(state, app.today).map(attentionRow);
  const reminder = backupReminder(state, app.today);
  if (reminder) items.push(backupRow(reminder));
  if (!items.length) return null;
  return h('section.section.attention', sectionTitle('Needs attention'), h('div.rows', items.slice(0, ATTENTION_MAX)));
}

/** Money owed to you, only while someone owes you. It opens the Owed page. */
function owedRow(state) {
  const { toYouTotal } = owedSummary(state);
  if (!toYouTotal) return null;
  return h('section.section.owed-link', h('div.rows', row('Owed to you', h('span.row-figure', money(toYouTotal)), { onclick: () => app.go('owed', { push: true }) })));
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
    attention(state),
    owedRow(state),
    h('section.section.settings-link', h('div.rows', row('Settings', icon('chevron', 'icon dim'), { onclick: () => app.go('settings') }))),
  );
  app.setDock(entryPair());
}
