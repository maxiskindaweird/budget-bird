// Insights: Month, Trends, Due and Habits. Everything here is worked out from the records, and
// it only shows them: bills are added and changed in Budgets (Due still opens each bill, to
// mark it paid). The view switch sits just above the tab bar; each view opens with something to read.
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { barRow, limitRow, row, sectionTitle, segmented, summary, field, emptyBird, closeButton } from '../ui.js';
import { menuButton } from '../menu.js';
import { inkCheck } from '../motion.js';
import { columnChart, pairTable } from '../chart.js';
import { monthView, worthNoticing, incomeVsSpending, spendingSeries, RANGES } from '../logic/insights.js';
import { budgetMonthFor, budgetMonthLabel, shiftBudgetMonth, inBudgetMonth } from '../logic/budgetMonth.js';
import { formatShort } from '../logic/dates.js';
import { formatMoney, divFloor } from '../logic/money.js';
import { categoryName } from '../logic/categories.js';
import { billsByDue } from '../logic/bills.js';
import { loggingStreak, withinLimitsStreak, milestones } from '../logic/habits.js';
import { openBillSheet, dueFigure } from '../sheets/bill.js';
import { openLimitSheet } from '../sheets/limit.js';
import { openEntrySheet } from '../sheets/entry.js';
import { sortNewest } from '../logic/ledger.js';
import { openSheet } from '../sheet.js';
import { openReview } from '../review.js';
import { reviewMonths } from '../logic/review.js';

const VIEWS = [
  ['month', 'Month'],
  ['trends', 'Trends'],
  ['due', 'Due'],
  ['habits', 'Habits'],
];
const CATS = 4;
const LIMITS = 3;
const PAID = 5;
let view = 'month';
let offset = 0;
let range = '30d';
const open = { cats: false, limits: false };
let lastRoot = null;

const rerender = () => render(lastRoot);

function showAll(key, count) {
  return h('button.text-btn.show-all', { type: 'button', onclick: () => { open[key] = true; rerender(); } }, `Show all (${count})`);
}

/* ---------- Month ---------- */

function earliestBudgetMonth(state) {
  if (!state.entries.length) return app.bm;
  const first = state.entries.reduce((m, e) => (e.date < m ? e.date : m), state.entries[0].date);
  return budgetMonthFor(first, state.settings.monthStartDay);
}

/** Earlier and later budget months, under the summary. */
function monthNav(canBack) {
  const prev = h('button.text-btn.flip-x', { type: 'button', aria: { label: 'Earlier month' }, disabled: !canBack, onclick: () => { offset -= 1; reset(); } }, icon('chevron'), 'Earlier');
  const next = h('button.text-btn', { type: 'button', aria: { label: 'Later month' }, disabled: offset >= 0, onclick: () => { offset += 1; reset(); } }, 'Later', icon('chevron'));
  return h('div.month-nav', prev, next);
}

function reset() {
  open.cats = false;
  open.limits = false;
  rerender();
}

/**
 * Monthly reviews (MONTHLY-REVIEW.md §1): every month that has ended with spending in it, one
 * line each, newest first. A month opens its review once the sheet has gone.
 */
function reviewsRow(state) {
  if (!reviewMonths(state, app.today).length) return null;
  return h('section.section', h('div.rows', row('Monthly reviews', icon('chevron', 'icon dim'), { onclick: openReviews })));
}

function openReviews() {
  let pick = null;
  openSheet({
    title: 'Monthly reviews',
    build(body, sheet) {
      const months = reviewMonths(app.state, app.today);
      body.append(
        h(
          'div.rows',
          months.map((m) =>
            row(m.title, formatMoney(m.total, { compact: true }), {
              onclick: () => {
                pick = m.bm;
                sheet.close();
              },
            }),
          ),
        ),
      );
      closeButton(sheet);
    },
    onClosed: () => pick && openReview(pick),
  });
}

function monthPage(state) {
  const bm = offset === 0 ? app.bm : shiftBudgetMonth(app.bm, offset);
  const canBack = bm.start > earliestBudgetMonth(state).start;
  const v = monthView(state, bm);
  const notes = worthNoticing(state, bm, app.today);
  // A month with nothing in it says so, rather than showing rows of zeros.
  if (!v.income && !v.spending && !v.byCategory.length) {
    return [summary({ label: budgetMonthLabel(bm), live: true }), emptyBird('No income or spending this month'), monthNav(canBack), reviewsRow(state)];
  }
  // Each category's bar is its share of the month's spending, so the bars add up to the whole.
  const whole = v.byCategory.reduce((a, c) => a + c.amount, 0) || 1;
  const cats = open.cats ? v.byCategory : v.byCategory.slice(0, CATS);
  const limits = [...v.limits].sort((a, b) => b.spent * a.limit - a.spent * b.limit);
  const shownLimits = open.limits ? limits : limits.slice(0, LIMITS);

  return [
    summary({
      label: budgetMonthLabel(bm),
      live: true,
      rows: [
        row('Income', formatMoney(v.income, { sign: v.income ? 'in' : 'none' }), { figureClass: v.income ? 'in' : '' }),
        row('Spending', formatMoney(v.spending, { sign: v.spending ? 'out' : 'none' }), { figureClass: v.spending ? 'out' : '' }),
        row('Net', formatMoney(v.net)),
      ],
    }),
    monthNav(canBack),
    notes.length ? h('section.section', sectionTitle('Worth noticing'), h('ul.rows.notes', notes.map((n) => h('li.row.note', n)))) : null,
    v.byCategory.length
      ? h(
          'section.section',
          sectionTitle('By category'),
          h('div.rows', cats.map((c) => barRow(categoryName(c.categoryId, app.state), formatMoney(c.amount, { compact: true }), c.amount / whole, `cat:${c.categoryId}`))),
          v.byCategory.length > cats.length ? showAll('cats', v.byCategory.length) : null,
        )
      : null,
    limits.length
      ? h(
          'section.section',
          sectionTitle('Limits'),
          h('div.rows', shownLimits.map((l) => limitRow(l, () => openLimitSheet(l.categoryId)))),
          limits.length > shownLimits.length ? showAll('limits', limits.length) : null,
        )
      : null,
    reviewsRow(state),
  ];
}

/* ---------- Trends ---------- */

function trendsPage(state) {
  const first = earliestBudgetMonth(state).start;
  const months = incomeVsSpending(state, app.today, 6)
    .filter((m) => m.start >= first)
    .map((m) => ({ ...m, partial: m.start === app.bm.start }))
    .reverse();
  const series = spendingSeries(state, app.today, range);
  const total = series.reduce((a, p) => a + p.amount, 0);
  const high = series.reduce((a, p) => (p.amount > a.amount ? p : a), series[0]);
  const per = range === '30d' ? 'day' : 'month';
  // The range is a menu that grows out of its button and shrinks back into it.
  const rangeMenu = menuButton({ id: 'trends-range', label: 'Range', options: RANGES.map((r) => ({ value: r.id, label: r.label })), value: range, onChange: (v) => { range = v; rerender(); } });
  const label = `Spending per ${per}, ${RANGES.find((r) => r.id === range).label.toLowerCase()}. Highest ${formatMoney(high.amount)} in ${high.label}.`;
  const income = months.reduce((a, m) => a + m.income, 0);
  const spending = months.reduce((a, m) => a + m.spending, 0);
  return [
    summary({
      label: months.length === 1 ? 'This month' : `Last ${months.length} months`,
      rows: [
        row('Income', formatMoney(income, { sign: income ? 'in' : 'none' }), { figureClass: income ? 'in' : '' }),
        row('Spending', formatMoney(spending, { sign: spending ? 'out' : 'none' }), { figureClass: spending ? 'out' : '' }),
      ],
    }),
    h('section.section', sectionTitle('Income and spending'), pairTable(months)),
    h(
      'section.section',
      sectionTitle('Spending over time'),
      h('div.fields.flush', field('Range', rangeMenu.el)),
      columnChart(series, { label, keyPrefix: `series:${range}` }),
      h(
        'div.rows',
        row('Total', formatMoney(total)),
        row(`Average a ${per}`, formatMoney(divFloor(total, series.length))),
        row(`Highest ${per}`, high.amount ? `${formatMoney(high.amount)}, ${high.label}` : formatMoney(0)),
      ),
    ),
  ];
}

/* ---------- Due ---------- */

function duePage(state) {
  const bills = billsByDue(state, app.today);
  const paid = sortNewest(state.entries.filter((e) => e.billId)).slice(0, PAID);
  const thisMonth = bills.filter((b) => b.overdue || inBudgetMonth(app.bm, b.due)).reduce((a, b) => a + b.bill.amount, 0);
  const paidThisMonth = state.entries.filter((e) => e.billId && inBudgetMonth(app.bm, e.date)).reduce((a, e) => a + e.amount, 0);
  const next = bills[0];
  return [
    summary({
      label: 'Due this month',
      figure: formatMoney(thisMonth),
      rows: bills.length
        ? [row('Paid this month', formatMoney(paidThisMonth)), row('Next', next.overdue ? h('strong.row-figure', `${next.bill.name}, overdue`) : `${next.bill.name}, ${formatShort(next.due, app.today)}`)]
        : [],
    }),
    h(
      'section.section',
      sectionTitle('Bills'),
      bills.length
        ? h('div.rows', bills.map((b) => row(b.bill.name, dueFigure(b), { onclick: () => openBillSheet(b.bill.id) })))
        : h('div.rows', row('No bills yet', h('span.row-figure.dim', 'Add them in Budgets'))),
    ),
    paid.length
      ? h(
          'section.section',
          sectionTitle('Paid recently'),
          h('div.rows', paid.map((e) => row(e.name, formatMoney(e.amount, { sign: 'out' }), { figureClass: 'out', flip: e.id, onclick: () => openEntrySheet({ entry: e }) }))),
        )
      : null,
  ];
}

/* ---------- Habits ---------- */

/** A milestone, as a line on a checklist (Max, 2026-12-15: the column of "Not yet" looked odd):
 *  the filter sheet's tick box, inked when reached; one still to come says how far along it is. */
function milestoneRow(m) {
  const box = h('span.check-box', { class: m.done ? 'on' : '', aria: { hidden: 'true' } }, inkCheck('ink-check box-check'));
  const figure = m.done ? h('span.visually-hidden', 'Done') : h('span.row-figure.dim', m.need > 1 ? `${m.have} of ${m.need}` : 'Not yet');
  return h('div.row.milestone', { class: m.done ? 'done' : '' }, box, h('span.row-name', m.label), figure);
}

function habitsPage(state) {
  const log = loggingStreak(state, app.today);
  const lim = withinLimitsStreak(state, app.today);
  // Reached ones first, then the rest in the order they come.
  const all = milestones(state, app.today);
  const list = [...all.filter((m) => m.done), ...all.filter((m) => !m.done)];
  const reached = all.filter((m) => m.done).length;
  return [
    h(
      'section',
      sectionTitle('Streaks'),
      h(
        'div.rows',
        row('Days logged in a row', `${log.current} · best ${log.best}`),
        row('Months within limits', lim.hasLimits ? `${lim.current} · best ${lim.best}` : h('span.row-figure.dim', 'No limits set')),
      ),
    ),
    h(
      'section.section',
      sectionTitle('Milestones', h('span.section-count', `${reached} of ${all.length}`)),
      h('div.rows', list.map(milestoneRow)),
    ),
  ];
}

export function render(root) {
  lastRoot = root;
  const state = app.state;
  const seg = segmented(VIEWS, view, (v) => {
    view = v;
    if (v !== 'month') offset = 0;
    rerender();
  }, 'View');
  const body =
    view === 'month' ? monthPage(state) : view === 'trends' ? trendsPage(state) : view === 'due' ? duePage(state) : habitsPage(state);
  root.replaceChildren();
  append(root, body);
  app.setDock(seg.el);
}
