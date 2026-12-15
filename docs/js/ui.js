// Shared building blocks: one-line rows, bar rows, form fields, segmented controls.
import { h, newId, icon } from './dom.js';
import { countTo, barTo, dissolve, shake, swapText, inkCheck, MS } from './motion.js';
import { formatMoney, currencySymbol, inputPlaceholder, decimals } from './logic/money.js';
import { categoryName } from './logic/categories.js';
import { app } from './ctx.js';

/** One line: name left, figure right. Pass onclick to make it a button. */
export function row(name, figure, { figureClass = '', onclick, flip, label } = {}) {
  const children = [h('span.row-name', name), figure instanceof Node ? figure : h('span.row-figure', { class: figureClass }, figure)];
  if (onclick) return h('button.row', { type: 'button', onclick, data: flip ? { flip } : undefined, aria: label ? { label } : undefined }, children);
  return h('div.row', { data: flip ? { flip } : undefined }, children);
}

/** A row with a thin bar drawn to scale under it. kind: '' (budget), 'over', 'goal'. */
export function barRow(name, figure, fraction, key, { kind = '', onclick, figureNode } = {}) {
  const fill = h('span.bar-fill');
  const bar = h('span.bar', { class: kind, aria: { hidden: 'true' }, data: { bar: key, to: String(Math.max(0, Math.min(1, fraction || 0))) } }, fill);
  barTo(fill, key, fraction);
  const fig = figureNode || h('span.row-figure', figure);
  const kids = [h('span.row-name', name), fig, bar];
  return onclick ? h('button.row.bar-row', { type: 'button', onclick }, kids) : h('div.row.bar-row', kids);
}

export function sectionTitle(text, action) {
  const title = h('h2.section-title', text);
  return action ? h('div.section-head', title, action) : title;
}

/** Segmented control. options: [[value, label]]. Returns { el, value, set }. */
export function segmented(options, value, onchange, label) {
  const el = h('div.segmented', { role: 'group', aria: label ? { label } : undefined });
  const buttons = options.map(([v, text]) =>
    h('button', { type: 'button', aria: { pressed: String(v === value) }, onclick: () => set(v, true) }, text),
  );
  el.append(...buttons);
  const api = { el, value };
  function set(v, fromUser) {
    if (api.value === v) return;
    api.value = v;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v)));
    if (fromUser) onchange?.(v);
  }
  api.set = set;
  return api;
}

let fieldSeq = 0;
/** A labelled form row on one ruled line. */
export function field(label, control) {
  const id = control.id || `f${++fieldSeq}`;
  control.id = id;
  return h('div.field', h('label', { htmlFor: id }, label), control);
}

/** Radio chips (categories, frequencies). Returns { el, value() }. */
export function radioChips(name, options, selected, label) {
  const el = h('div.chips', { role: 'radiogroup', aria: label ? { label } : undefined });
  for (const o of options) {
    const input = h('input', { type: 'radio', name, value: o.id, checked: o.id === selected });
    el.append(h('label.chip', input, o.name));
  }
  return {
    el,
    value: () => el.querySelector('input:checked')?.value ?? null,
  };
}

/** The big amount input with the currency symbol in front, as a label (HK$, €, ¥), and a clear
 *  button once it has digits (they dissolve). */
export function amountInput({ value = '', autofocus = false, label = 'Amount' } = {}) {
  const input = h('input', {
    type: 'text',
    inputMode: decimals() ? 'decimal' : 'numeric',
    autocomplete: 'off',
    placeholder: inputPlaceholder(),
    value,
    autofocus,
    enterKeyHint: 'next',
    aria: { label },
  });
  if (autofocus) input.setAttribute('autofocus', '');
  const clear = h(
    'button.icon-btn.amount-clear',
    { type: 'button', hidden: !value, aria: { label: 'Clear amount' }, onclick: () => { dissolve(input); input.focus(); } },
    icon('close'),
  );
  input.addEventListener('input', () => (clear.hidden = !input.value));
  return { el: h('div.amount-field', h('span.currency', { aria: { hidden: 'true' } }, currencySymbol().symbol), input, clear), input };
}

/** An amount that can't be used: say why, shake the field (no sound), and put the cursor back. */
export function refuseAmount(error, text, amount) {
  error.textContent = text;
  shake(amount.el);
  amount.input.focus();
}

/** After a save: the sheet's main button says "Saved" (or `text`) as the sheet goes. */
export function savedAndClose(sheet, text = 'Saved') {
  const btn = sheet.dialog.querySelector('.sheet-foot .btn.primary');
  if (btn) swapText(btn, text);
  sheet.close({ delay: MS.swap });
}

/** A checkbox row whose check is drawn in ink when it is ticked. */
export function checkRow(label, checked, onchange) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onchange(input.checked));
  return h('label.check-row', input, h('span.check-box', { aria: { hidden: 'true' } }, inkCheck('ink-check box-check')), h('span.check-label', label));
}

/** "$300 / 1,200": the first figure counts to its new value after a save (its last digit
 *  settles 2px); the total after the slash stays still. Same text as formatPair. */
export function pairFigure(key, value, total) {
  const first = h('span');
  countTo(first, key, value, (c) => formatMoney(c, { compact: true }));
  return [first, ` / ${formatMoney(total, { compact: true, symbol: false })}`];
}

/** A budget limit: "Food · $720 / 1,000" with its bar; over the limit says "Over" and the bar turns money-out. */
export function limitRow({ categoryId, spent, limit }, onclick) {
  const over = spent > limit;
  const fig = h('span.row-figure', over ? h('strong.over-word', 'Over') : null, pairFigure(`budget-figure:${categoryId}`, spent, limit));
  return barRow(categoryName(categoryId, app.state), null, spent / limit, `budget:${categoryId}`, { kind: over ? 'over' : '', figureNode: fig, onclick });
}

/** Max's bird on a round blue wash, for a page with nothing in it yet. */
export function emptyBird(text) {
  return h(
    'figure.empty-bird',
    h('span.empty-wash', { aria: { hidden: 'true' } }),
    h('img', { src: './brand/bird-512.png', alt: '', width: 112, height: 115, decoding: 'async' }),
    text ? h('figcaption', text) : null,
  );
}

/**
 * The summary that opens a page: a dim label, an optional figure, then plain rows. Nothing in
 * it can be tapped, so the top quarter of every page is for reading, not reaching.
 */
export function summary({ label, figure = null, figureClass = '', rows = [], live = false }) {
  return h(
    'div.summary',
    h('p.summary-label', { aria: live ? { live: 'polite' } : undefined }, label),
    figure === null ? null : figure instanceof Node ? figure : h('p.summary-figure', { class: figureClass }, figure),
    rows.length ? h('div.rows.summary-rows', rows) : null,
  );
}

/** A sheet's bottom buttons for a form: [Cancel] beside a full-width [Save]. */
export function formButtons(sheet, form, saveLabel, { cancelLabel = 'Cancel', onCancel } = {}) {
  if (!form.id) form.id = newId('form');
  sheet.setFoot(
    h('button.btn.secondary', { type: 'button', onclick: () => (onCancel ? onCancel() : sheet.close()) }, cancelLabel),
    h('button.btn.primary', { type: 'submit', form: form.id }, saveLabel),
  );
}

/** An information sheet's bottom button. */
export function closeButton(sheet) {
  sheet.setFoot(h('button.btn.secondary.wide', { type: 'button', onclick: () => sheet.close() }, 'Close'));
}

/**
 * The This month meter (FEATURES-2.md §7), from logic/meter.js:
 *   This month                    62% used
 *   [===========-------------------]
 *   Resets in 12 days · $88 a day within limits      (or: $120 over · Resets in 12 days)
 * It counts only categories with a limit. Over their total, the bar is full in the money-out
 * colour. "Within limits" keeps the daily figure from reading as a second Available to spend.
 */
export function monthMeter(m, key, onclick) {
  const over = m.over > 0;
  const fill = h('span.bar-fill');
  const bar = h('span.bar.meter-bar', { class: over ? 'over' : '', aria: { hidden: 'true' }, data: { bar: key, to: String(m.fraction) } }, fill);
  barTo(fill, key, m.fraction);
  const foot = over
    ? `${formatMoney(m.over, { compact: true })} over · ${m.resets}`
    : `${m.resets} · ${formatMoney(m.perDay, { compact: true })} a day within limits`;
  const kids = [
    h('span.meter-head', h('span.meter-name', 'This month'), h('span.meter-used', { class: over ? 'out' : '' }, `${m.percent}% used`)),
    bar,
    h('span.meter-foot', foot),
  ];
  return onclick ? h('button.meter', { type: 'button', onclick }, kids) : h('div.meter', kids);
}
