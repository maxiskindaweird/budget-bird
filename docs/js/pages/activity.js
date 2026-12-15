// Activity: this budget month's money in and out, then the full history grouped by date.
// Search and Filter sit just above the tab bar. Search matches name, note, category and amount
// (FEATURES-2.md §5) and works with the filters, which live in a sheet: a type (Owed among
// them), and category checkboxes within it. Swipe a row left to delete it, with Undo.
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { iconSwap, dissolve } from '../motion.js';
import { swipeToDelete } from '../swipe.js';
import { row, segmented, emptyBird, summary, checkRow } from '../ui.js';
import { openSheet } from '../sheet.js';
import { feedItems } from '../feed.js';
import { dayHeader } from '../logic/dates.js';
import { periodTotals } from '../logic/ledger.js';
import { budgetMonthLabel } from '../logic/budgetMonth.js';
import { formatMoney } from '../logic/money.js';
import { allCategories } from '../logic/categories.js';
import { searchKeys } from '../logic/search.js';
import { openItem } from '../sheets/open.js';
import { deleteWithUndo, entryPair } from '../sheets/entry.js';
import { deleteMoveWithUndo } from '../sheets/move.js';
import { owedLink } from './owed.js';

const COLLAPSED = 13;
let type = 'all';
let categories = new Set(); // ticked categories within the type; none ticked shows them all
let expanded = false;
let lastRoot = null;
let query = '';
let dockParts = null;

const TYPES = [
  ['all', 'All'],
  ['out', 'Spending'],
  ['in', 'Income'],
  ['goal', 'Goals'],
  ['owed', 'Owed'],
];

/** Owed: split spends, and money paid back either way. */
const isOwed = (it) => it.kind === 'entry' && (it.ref.share !== undefined || it.ref.owedId !== undefined);

function matches(it, keys) {
  if (keys && !keys.has(it.key)) return false;
  if (type === 'owed') return isOwed(it);
  if (type !== 'all' && it.type !== type) return false;
  return !categories.size || categories.has(it.categoryId);
}

/** How many filters are on: the type, and each ticked category. */
const filterCount = () => (type !== 'all') + categories.size;

function setFilter(nextType, nextCategories) {
  type = nextType;
  categories = nextCategories;
  expanded = false;
  render(lastRoot);
}

/** The filter sheet: changes show at once behind it; Clear turns every filter off. */
function openFilterSheet() {
  let draw = null; // build's fill(), for ready() to measure with
  openSheet({
    title: 'Filter',
    build(body, sheet) {
      const clear = h('button.btn.secondary', { type: 'button', onclick: () => { setFilter('all', new Set()); fill(); } }, 'Clear');
      sheet.setFoot(clear, h('button.btn.primary', { type: 'button', onclick: () => sheet.close() }, 'Done'));
      // A tick redraws only the page behind, never the sheet, so each check draws itself in ink.
      // shown: the type drawn (only measuring draws another).
      function fill(shown = type) {
        const seg = segmented(TYPES, shown, (v) => { setFilter(v, new Set()); fill(); }, 'Type');
        const list = shown === 'out' || shown === 'in' ? allCategories(app.state).filter((c) => c.type === shown) : null;
        const box = (c) =>
          checkRow(c.name, categories.has(c.id), (on) => {
            const next = new Set(categories);
            if (on) next.add(c.id);
            else next.delete(c.id);
            setFilter(type, next);
            clear.disabled = !filterCount();
          });
        body.replaceChildren(
          ...[
            h('div.seg-wrap', seg.el),
            list ? h('fieldset.check-group', h('legend.field-label', 'Category'), h('div.check-grid', list.map(box))) : null,
          ].filter(Boolean),
        );
        clear.disabled = !filterCount();
      }
      fill();
      draw = fill;
    },
    // One height whichever type is picked, the tallest (Max, 2026-12-15: it grew and shrank as the
    // type changed). Measured before it slides up, so the sizes drawn to measure are never seen.
    ready(body) {
      const panel = body.parentElement;
      let tallest = 0;
      for (const [t] of TYPES) {
        draw(t);
        tallest = Math.max(tallest, panel.offsetHeight);
      }
      draw();
      panel.style.minHeight = `${tallest}px`;
    },
  });
}

/** This budget month's money in and out. With a search or a filter on, only what matches counts. */
function monthSummary(state, items = null) {
  const entries = items ? items.filter((it) => it.kind === 'entry').map((it) => it.ref) : state.entries;
  const { income, spending } = periodTotals(entries, app.bm);
  return summary({
    label: items ? `${budgetMonthLabel(app.bm)} · matching` : budgetMonthLabel(app.bm),
    rows: [
      row('Money in', formatMoney(income, { sign: income ? 'in' : 'none' }), { figureClass: income ? 'in' : '' }),
      row('Money out', formatMoney(spending, { sign: spending ? 'out' : 'none' }), { figureClass: spending ? 'out' : '' }),
    ],
  });
}

/** Money owed, at the end of the list (Max, 2026-12-15: Activity leads there too, not only
 *  Settings). Not at the top, where nothing is tappable. Left out of search and filter results. */
function owedSection(state) {
  return h('section.section.owed-end', { data: { flip: 'owed-end' } }, h('div.rows', owedLink(state)));
}

/** Search and Filter, kept from one render to the next so typing never loses its place. */
function dock() {
  if (!dockParts) {
    const input = h('input.search-input', {
      type: 'search',
      enterKeyHint: 'search',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: false,
      placeholder: 'Search',
      aria: { label: 'Search activity' },
    });
    const clear = h('button.icon-btn.search-clear', { type: 'button', hidden: true, aria: { label: 'Clear search' } }, icon('close'));
    input.addEventListener('input', () => {
      clear.hidden = !input.value;
      if (query === input.value) return;
      query = input.value;
      expanded = false;
      render(lastRoot);
    });
    // The clear button's letters dissolve, right to left (MOTION-PASS.md #11).
    clear.addEventListener('click', () => {
      dissolve(input);
      input.focus();
    });
    const badge = iconSwap('activity:filter', filterCount(), (k) => (k ? h('span.badge', String(k)) : icon('filter')));
    const filter = h('button.btn.secondary.dock-btn.filter-btn', { type: 'button', aria: { haspopup: 'dialog' }, onclick: openFilterSheet }, badge, h('span', 'Filter'));
    const wrap = h('div.search-dock', h('label.search-field', icon('search', 'icon dim'), input, clear), filter);
    dockParts = { wrap, input, badge, filter };
  }
  const n = filterCount();
  dockParts.badge.setState(n);
  dockParts.filter.setAttribute('aria-label', n ? `Filter (${n})` : 'Filter');
  return dockParts.wrap;
}

export function render(root) {
  lastRoot = root;
  const all = feedItems(app.state);
  root.replaceChildren();
  if (!all.length) {
    type = 'all';
    categories = new Set();
    query = '';
    if (dockParts) dockParts.input.value = '';
    app.setDock(entryPair());
    return append(root, monthSummary(app.state), emptyBird('No entries yet'), owedSection(app.state));
  }
  const keys = searchKeys(app.state, query);
  const items = all.filter((it) => matches(it, keys));
  const shown = expanded ? items : items.slice(0, COLLAPSED);

  const list = h('div.feed');
  let day = null;
  for (const it of shown) {
    if (it.date !== day) {
      day = it.date;
      list.append(h('h2.day-head', { data: { flip: `day:${day}` } }, dayHeader(day, app.today)));
    }
    list.append(feedRow(it));
  }

  const narrowed = Boolean(query.trim()) || filterCount() > 0;
  append(
    root,
    monthSummary(app.state, narrowed ? items : null),
    items.length ? list : h('p.nothing', query.trim() ? `Nothing matches “${query.trim()}”.` : 'Nothing matches.'),
    items.length > shown.length
      ? h('button.text-btn.show-all', { type: 'button', data: { flip: 'show-all' }, onclick: () => { expanded = true; render(root); } }, `Show all (${items.length})`)
      : null,
    narrowed ? null : owedSection(app.state),
  );
  // The Filter button's icon becomes the count of filters on (an icon swap).
  app.setDock(dock());
}

/** A row in the feed. Entries and goal moves made by hand can be swiped left to delete. */
function feedRow(it) {
  const el = row(it.name, it.figure, { figureClass: it.cls, onclick: () => openItem(it) });
  const auto = it.kind !== 'entry' && it.ref.entryId; // saved automatically from income: goes with it
  if (auto) {
    el.dataset.flip = it.key;
    return el;
  }
  return swipeToDelete(
    el,
    () => {
      if (it.kind === 'entry') return deleteWithUndo(it.ref);
      const why = deleteMoveWithUndo(it.ref);
      if (why) app.toast(why, { kind: 'note' });
      return !why;
    },
    it.key,
  );
}
