// Add or edit an entry. The Spend sheet opens with your quick spends (up to 6) as chips: a tap
// saves that entry for today. A spend that would go over its limit makes the bird ask first.
// A spend can be split (FEATURES-2.md §6): the whole amount leaves your balance, only your
// share counts as spending, and the rest is owed to you.
import { h, newId, icon } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { amountInput, field, segmented, formButtons, refuseAmount, savedAndClose, row } from '../ui.js';
import { menuButton } from '../menu.js';
import { parseAmount, toInput, formatMoney } from '../logic/money.js';
import { pickerOptions, defaultCategory, isCategory, categoryName, ADJUST, OWED } from '../logic/categories.js';
import { isValidDate, formatShort } from '../logic/dates.js';
import { addEntry, updateEntry, deleteEntry, takeEntry, putBackEntry, addPreset, canAddPreset, MAX_PRESETS } from '../logic/actions.js';
import { planSplit, parseNames, addSplitSpend, updateSplitSpend, splitItems, splitLocked, MIN_PEOPLE, MAX_PEOPLE } from '../logic/owed.js';
import { overspendFor, askBeforeOver } from '../birdcheck.js';

const ids = () => ({ moveId: newId('m'), createdAt: Date.now() });

/**
 * A new entry half-typed when its sheet went away (a tap on the scrim, a drag down, Escape, the
 * lock) waits here, one per type, and fills the next Spend or Income sheet. Cancel, Add or a
 * quick spend clears it. Kept in memory only: nothing half-typed is ever saved to the phone.
 */
const drafts = { out: null, in: null };
const owedIdsFor = (split) => split.owed.map(() => newId('o'));

function recentNames(state, type) {
  const seen = new Set();
  for (let i = state.entries.length - 1; i >= 0 && seen.size < 30; i--) {
    const e = state.entries[i];
    if (e.type === type && !e.billId) seen.add(e.name);
  }
  return [...seen];
}

/** Delete an entry with Undo. A split spend takes what's owed for it (and any paying back)
 *  with it; Undo puts everything back exactly, and its goal saving if the goal still exists. */
export function deleteWithUndo(entry) {
  const { state, removed } = takeEntry(app.state, entry.id);
  if (!removed) return;
  app.commit(state);
  app.toast(`Deleted ${entry.name}.`, {
    kind: 'undo',
    action: {
      label: 'Undo',
      run: () => {
        const goals = new Set(app.state.goals.map((g) => g.id));
        app.commit(putBackEntry(app.state, { ...removed, moves: removed.moves.filter((m) => goals.has(m.goalId)) }), { fresh: [entry.id] });
      },
    },
  });
}

/**
 * The Split row in the Spend sheet: off, or split between people (2–10, you included) or by
 * your share typed in. Names are optional: one owed item each, or one for the rest.
 * value(cents) → { split } (null when off) or { error }.
 */
function splitControls(entry) {
  const items = entry ? splitItems(app.state, entry.id) : [];
  const was = entry?.share !== undefined;
  const names0 = items.filter((o) => o.person).map((o) => o.person);
  let people = MIN_PEOPLE;
  let mode = 'equal';
  if (was) {
    if (names0.length && planSplit(entry.amount, { names: names0 }).share === entry.share) people = names0.length + 1;
    else {
      const n = [...Array(MAX_PEOPLE - 1)].map((_, i) => i + MIN_PEOPLE).find((k) => planSplit(entry.amount, { people: k }).share === entry.share);
      if (n && !names0.length) people = n;
      else mode = 'mine';
    }
  }
  const on = h('input.switch', { type: 'checkbox', role: 'switch', checked: was, id: newId('split') });
  const count = h('span.stepper-value', { aria: { live: 'polite' } });
  const less = h('button.icon-btn', { type: 'button', aria: { label: 'One person fewer' } }, icon('minus'));
  const more = h('button.icon-btn', { type: 'button', aria: { label: 'One more person' } }, icon('plus'));
  const share = h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '0.00', value: was && mode === 'mine' ? toInput(entry.share) : '' });
  const names = h('input', { type: 'text', maxLength: 400, autocomplete: 'off', autocapitalize: 'words', placeholder: 'Optional: Amy, Ben', value: names0.join(', ') });
  const line = h('p.form-note.split-line', { aria: { live: 'polite' } });
  let amountNow = entry?.amount ?? 0;

  const stepper = h('div.field', h('span.field-label', 'People, including you'), h('div.stepper', less, count, more));
  const shareField = field('Your share', share);
  const seg = segmented([['equal', 'Equally'], ['mine', 'My share']], mode, (v) => { mode = v; draw(); }, 'Split');
  const panel = h('div.split-panel', h('div.seg-wrap', seg.el), stepper, shareField, field('Split with', names), line);

  function opts() {
    const list = parseNames(names.value);
    if (mode === 'mine') {
      const cents = share.value.trim() === '' ? null : parseAmount(share.value);
      return { share: cents === null ? -1 : cents, names: list };
    }
    return { people, names: list };
  }
  function draw() {
    const list = parseNames(names.value);
    if (list.length) people = Math.min(MAX_PEOPLE, list.length + 1);
    count.textContent = `${people} people`;
    less.disabled = list.length > 0 || people <= MIN_PEOPLE;
    more.disabled = list.length > 0 || people >= MAX_PEOPLE;
    panel.hidden = !on.checked;
    stepper.hidden = mode !== 'equal';
    shareField.hidden = mode !== 'mine';
    const plan = amountNow ? planSplit(amountNow, opts()) : null;
    const owed = plan?.ok ? plan.owed.reduce((a, o) => a + o.amount, 0) : 0;
    line.textContent = plan?.ok ? `You pay ${formatMoney(plan.share)}. ${formatMoney(owed)} is owed to you.` : '';
  }
  less.addEventListener('click', () => { people = Math.max(MIN_PEOPLE, people - 1); draw(); });
  more.addEventListener('click', () => { people = Math.min(MAX_PEOPLE, people + 1); draw(); });
  for (const el of [on, share, names]) el.addEventListener('input', draw);
  draw();

  if (entry && splitLocked(app.state, entry.id)) {
    const owed = items.reduce((a, o) => a + o.amount, 0);
    return {
      el: h('div.split', h('p.form-note', `Split: ${formatMoney(owed)} owed to you. Someone has paid some back, so the split can’t change.`)),
      setAmount() {},
      value: () => ({ split: undefined }),
    };
  }
  return {
    el: h('div.split', h('div.field', h('label.wide', { htmlFor: on.id }, 'Split with others'), on), panel),
    setAmount(cents) {
      amountNow = cents || 0;
      draw();
    },
    value(cents) {
      if (!on.checked) return { split: null };
      const plan = planSplit(cents, opts());
      return plan.ok ? { split: plan } : { error: plan.reason };
    },
  };
}

/** Balance adjustments and paying back have no form: what they were, and Delete. */
function openRecordSheet(entry) {
  const owedItem = entry.owedId ? (app.state.owed ?? []).find((o) => o.id === entry.owedId) : null;
  const title = entry.categoryId === ADJUST ? entry.name : entry.type === 'in' ? 'Paid back to you' : 'You paid back';
  openSheet({
    title,
    build(body, sheet) {
      body.append(
        h(
          'div.rows',
          row('Amount', formatMoney(entry.amount, { sign: entry.type === 'in' ? 'in' : 'out' })),
          owedItem ? row(entry.type === 'in' ? 'From' : 'To', owedItem.person || 'Split') : null,
          row('Date', formatShort(entry.date, app.today)),
        ),
        h('div.sheet-links', h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); deleteWithUndo(entry); } }, 'Delete')),
      );
      sheet.setFoot(h('button.btn.primary', { type: 'button', onclick: () => sheet.close() }, 'Done'));
    },
  });
}

function presetLabel(p) {
  const amount = formatMoney(p.amount, { compact: true, symbol: false, sign: p.type === 'in' ? 'in' : 'none' });
  // The plus says a tap adds it straight away.
  return [icon('plus', 'icon chip-plus'), h('span', p.name), h('span.num', amount)];
}

/** A quick spend's chip in the sheet: one tap logs it for today (the bird asks first if it goes over). */
function presetChips(type, sheet) {
  const list = app.state.presets.filter((p) => p.type === type).slice(0, MAX_PRESETS);
  if (!list.length) return null;
  return h(
    'div.chips.scroller.fade-end',
    { role: 'group', aria: { label: type === 'in' ? 'Quick income' : 'Quick spends' } },
    list.map((p) =>
      h(
        'button.chip',
        { type: 'button', onclick: (e) => logPreset(p, sheet, e.currentTarget), aria: { label: `Log ${p.name}, ${formatMoney(p.amount)}` } },
        presetLabel(p),
      ),
    ),
  );
}

/** Log a preset for today, from its chip in the sheet; the sheet closes and the bird flies. */
export function logPreset(preset, sheet = null, chip = null) {
  const entry = {
    id: newId('e'),
    type: preset.type,
    name: preset.name,
    amount: preset.amount,
    categoryId: preset.categoryId,
    date: app.today,
    note: '',
    createdAt: Date.now(),
  };
  const save = (asked) => {
    if (sheet) {
      sheet.discardDraft = true;
      sheet.close();
    }
    app.commit(addEntry(app.state, entry, ids()), { fresh: [entry.id], sound: entry.type, fly: entry.type, quietAlerts: asked ? entry.categoryId : null });
    app.toast(`${entry.name}, ${formatMoney(entry.amount, { sign: entry.type === 'in' ? 'in' : 'out' })}`, {
      kind: 'undo',
      action: { label: 'Undo', run: () => app.commit(deleteEntry(app.state, entry.id)) },
    });
  };
  const check = sheet ? overspendFor(entry) : null;
  if (!check) return save(false);
  askBeforeOver({ sheet, entry, check, onSpend: () => save(true), onCancel: () => chip?.focus({ preventScroll: true }) });
}

/** openEntrySheet({ type }) to add; openEntrySheet({ entry }) to edit. */
/** Income and Spend, side by side in the dock above the tabs: the main one on the right. */
export function entryPair() {
  return h(
    'div.dock-pair.quick-actions',
    h('button.btn.secondary', { type: 'button', onclick: () => openEntrySheet({ type: 'in' }) }, 'Income'),
    h('button.btn.primary', { type: 'button', onclick: () => openEntrySheet({ type: 'out' }) }, 'Spend'),
  );
}

export function openEntrySheet({ type = 'out', entry = null } = {}) {
  if (entry && (entry.categoryId === ADJUST || entry.categoryId === OWED || entry.owedId)) return openRecordSheet(entry);
  const editing = Boolean(entry);
  const isBill = Boolean(entry?.billId);
  let kind = entry ? entry.type : type;
  const titleFor = (k) => (editing ? 'Edit entry' : k === 'in' ? 'Add income' : 'Add spending');
  const draft = editing ? null : drafts[kind];
  let keep = null; // reads the form for a draft, once built

  openSheet({
    title: titleFor(kind),
    // Split with others (and, when editing, Spending or Income) changes what the sheet holds: it
    // keeps its full height, so a switch never makes it jump taller or shorter (Max, 2026-12-15).
    className: !isBill && (editing || kind === 'out') ? 'full' : '',
    onClosed: () => {
      if (editing) return;
      const d = keep?.();
      drafts[kind] = d && !keep.discard ? d : null;
    },
    build(body, sheet) {
      const amount = amountInput({ value: entry ? toInput(entry.amount) : draft?.amount ?? '', autofocus: !editing });
      const listId = newId('names');
      const names = h('datalist', { id: listId });
      const name = h('input', {
        type: 'text',
        maxLength: 80,
        autocomplete: 'off',
        autocapitalize: 'sentences',
        enterKeyHint: 'done',
        value: entry?.name ?? draft?.name ?? '',
      });
      name.setAttribute('list', listId);
      const catSlot = h('div');
      let cats;
      const date = h('input', { type: 'date', value: entry?.date ?? draft?.date ?? app.today, required: true });
      const note = h('textarea', { rows: 1, maxLength: 500, value: entry?.note ?? draft?.note ?? '' });
      const split = isBill ? null : splitControls(entry);
      amount.input.addEventListener('input', () => split?.setAmount(parseAmount(amount.input.value)));
      const toPresets = h('input', { type: 'checkbox' });
      const keepRow = h('label.check', toPresets, 'Add to quick spends');
      const chipSlot = h('div.preset-slot');
      const error = h('p.form-error', { role: 'alert' });

      function fillFor(k) {
        const current = cats?.value();
        const own = entry && entry.type === k ? entry.categoryId : null;
        const pick = current && isCategory(app.state, current, k) ? current : own ?? defaultCategory(app.state, k);
        // A dropdown that grows out of its button: your six most-used categories first.
        const options = pickerOptions(app.state, k, own ?? pick);
        cats = menuButton({
          label: 'Category',
          options: options.map((c) => ({ value: c.id, label: c.name })),
          value: pick,
          divideAfter: Math.min(6, options.length - 1),
          onChange: (v) => (name.placeholder = categoryName(v, app.state)),
        });
        catSlot.replaceChildren(h('div.fields.flush', field('Category', cats.el)));
        name.placeholder = categoryName(pick, app.state);
        if (split) split.el.hidden = k !== 'out';
        names.replaceChildren(...recentNames(app.state, k).map((n) => h('option', { value: n })));
        // Quick spends at the top of a new entry; quick income only where an old save has some.
        if (!editing) chipSlot.replaceChildren(...[presetChips(k, sheet)].filter(Boolean));
        keepRow.hidden = editing || k !== 'out' || !canAddPreset(app.state, 'out');
        if (keepRow.hidden) toPresets.checked = false;
      }
      fillFor(kind);
      if (draft?.categoryId && isCategory(app.state, draft.categoryId, kind)) {
        cats.set(draft.categoryId);
        name.placeholder = categoryName(draft.categoryId, app.state);
      }

      // What a draft keeps: only something typed counts (a date alone doesn't).
      keep = () => {
        const d = { amount: amount.input.value.trim(), name: name.value.trim(), note: note.value.trim(), categoryId: cats.value(), date: date.value };
        return d.amount || d.name || d.note ? d : null;
      };
      Object.defineProperty(keep, 'discard', { get: () => sheet.discardDraft === true });

      const seg = segmented(
        [['out', 'Spending'], ['in', 'Income']],
        kind,
        (v) => {
          kind = v;
          sheet.setTitle(titleFor(v));
          fillFor(v);
        },
        'Type',
      );

      function save(e) {
        e.preventDefault();
        const cents = parseAmount(amount.input.value);
        if (!cents) return refuseAmount(error, 'Enter an amount.', amount);
        if (!isValidDate(date.value)) {
          error.textContent = 'Pick a date.';
          return date.focus();
        }
        const categoryId = cats.value();
        const splitting = kind === 'out' && split ? split.value(cents) : { split: null };
        if (splitting.error) {
          error.textContent = splitting.error;
          return;
        }
        const { share: _old, ...rest } = entry || {};
        const record = {
          ...rest,
          id: entry?.id ?? newId('e'),
          type: kind,
          name: name.value.trim() || categoryName(categoryId, app.state),
          amount: cents,
          categoryId,
          date: date.value,
          note: note.value.trim(),
          createdAt: entry?.createdAt ?? Date.now(),
        };
        if (splitting.split) record.share = splitting.split.share;
        else if (splitting.split === undefined && entry?.share !== undefined) record.share = entry.share;
        const commit = (asked) => {
          let next;
          if (splitting.split || (editing && entry.share !== undefined)) {
            const made = editing
              ? updateSplitSpend(app.state, record, splitting.split === undefined ? { share: entry.share, owed: [] } : splitting.split, { owedIds: splitting.split ? owedIdsFor(splitting.split) : [], createdAt: Date.now() })
              : { ok: true, state: addSplitSpend(app.state, record, splitting.split, { owedIds: owedIdsFor(splitting.split), createdAt: Date.now() }) };
            if (!made.ok) {
              error.textContent = made.reason;
              return;
            }
            next = made.state;
          } else {
            next = editing ? updateEntry(app.state, record) : addEntry(app.state, record, ids());
          }
          if (!editing && toPresets.checked) {
            next = addPreset(next, { id: newId('p'), name: record.name, type: record.type, amount: record.amount, categoryId });
          }
          sheet.discardDraft = true;
          savedAndClose(sheet);
          // A new entry sends the bird; an edit doesn't, unless the bird already came to ask.
          app.commit(next, {
            fresh: editing ? [] : [record.id],
            sound: kind,
            fly: editing && !asked ? null : kind,
            quietAlerts: asked ? categoryId : null,
          });
          // A new entry can be taken back, as a quick spend's can (a split takes its owed items too).
          if (!editing) {
            app.toast(`${record.name}, ${formatMoney(record.amount, { sign: kind === 'in' ? 'in' : 'out' })}`, {
              kind: 'undo',
              action: { label: 'Undo', run: () => app.state.entries.some((x) => x.id === record.id) && app.commit(takeEntry(app.state, record.id).state) },
            });
          }
        };
        const check = overspendFor(record, editing ? entry : null);
        if (!check) return commit(false);
        askBeforeOver({ sheet, entry: record, check, onSpend: () => commit(true), onCancel: () => amount.input.focus() });
      }

      const form = h(
        'form',
        { onsubmit: save, novalidate: true },
        chipSlot,
        // Home already asked Spend or Income: the switch is only for changing an entry's type.
        editing && !isBill ? h('div.seg-wrap', seg.el) : null,
        amount.el,
        h('div.fields.flush', field('Name', name), names),
        catSlot,
        split?.el,
        h('div.fields.flush', field('Date', date), field('Note', note)),
        keepRow,
        error,
        editing
          ? h('div.sheet-links', h('button.text-btn', { type: 'button', onclick: () => { sheet.close(); deleteWithUndo(entry); } }, 'Delete entry'))
          : null,
      );
      body.append(form);
      formButtons(sheet, form, editing ? 'Save' : 'Add', {
        onCancel: () => {
          sheet.discardDraft = true;
          sheet.close();
        },
      });
    },
  });
}
