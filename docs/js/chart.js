// Two small charts in HTML, drawn to scale with their numbers beside them.
import { h } from './dom.js';
import { barTo } from './motion.js';
import { formatMoney } from './logic/money.js';

/** Columns over time with a labelled scale: the top line is the highest value. */
export function columnChart(points, { label, keyPrefix }) {
  const max = Math.max(0, ...points.map((p) => p.amount));
  const top = max > 0 ? max : 100;
  const plot = h('div.colchart-plot');
  for (const p of points) {
    const fill = h('span.col-fill');
    const col = h('span.col', { title: `${p.label}: ${formatMoney(p.amount)}` }, fill);
    plot.append(col);
    barTo(fill, `${keyPrefix}:${p.key}`, p.amount / top, { axis: 'y' });
  }
  const first = points[0]?.label ?? '';
  const last = points[points.length - 1]?.label ?? '';
  return h(
    'figure.colchart',
    { role: 'img', aria: { label } },
    h('div.colchart-scale', { aria: { hidden: 'true' } }, h('span.num', formatMoney(top, { compact: true })), h('span.num', formatMoney(0, { compact: true }))),
    plot,
    h('div.colchart-x', { aria: { hidden: 'true' } }, h('span', first), h('span', last)),
  );
}

/** Income against spending per budget month: two bars per month, figures in a column. */
export function pairTable(months) {
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.spending]));
  const line = (kind, amount, key) => {
    const fill = h('span.bar-fill');
    barTo(fill, key, amount / max);
    return h(
      'div.pair-line',
      h('span.bar', { class: kind === 'in' ? 'in-bar' : 'out-bar' }, fill),
      h('span.mono', { class: amount ? kind : 'dim' }, formatMoney(amount, { sign: amount ? (kind === 'in' ? 'in' : 'out') : 'none', symbol: false, compact: true })),
    );
  };
  return h(
    'div.pairs',
    months.map((m) =>
      h(
        'div.pair',
        { role: 'group', aria: { label: `${m.label}${m.partial ? ' so far' : ''}: income ${formatMoney(m.income)}, spending ${formatMoney(m.spending)}` } },
        // The month still running is marked: it isn't a full month yet.
        h('span.pair-label', m.label, m.partial ? h('span.pair-sub', 'so far') : null),
        h('div.pair-bars', line('in', m.income, `trend:in:${m.start}`), line('out', m.spending, `trend:out:${m.start}`)),
      ),
    ),
  );
}
