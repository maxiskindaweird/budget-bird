// Settings → Categories (FEATURES-2.md §4). One sheet, two views: the list (Spending or Income,
// drag a row's grip to reorder, tap to rename, archived ones at the end with Restore) and the
// form (name; Archive, or Delete while nothing has ever used it). Everything links by id, so a
// rename carries the history and the limit with it. 20 in use at most.
import { h, newId, icon } from '../dom.js';
import { app } from '../ctx.js';
import { openSheet } from '../sheet.js';
import { field, formButtons, closeButton, segmented, sectionTitle } from '../ui.js';
import { allCategories, listCategories, activeCount, categoryInUse, MAX_ACTIVE, NAME_MAX } from '../logic/categories.js';
import { addCategory, renameCategory, moveCategory, archiveCategory, restoreCategory, deleteCategory } from '../logic/actions.js';

let type = 'out';

/** Where `id` lands when dropped at position `to` of the active list, as moveCategory counts. */
function targetIndex(state, id, to) {
  const active = listCategories(state, type);
  const from = active.findIndex((c) => c.id === id);
  // moveCategory counts within the type's own order, archived included, without the moved one.
  const order = allCategories(state).filter((c) => c.type === type && c.id !== id);
  const at = order.findIndex((c) => c.id === active[to].id);
  return to > from ? at + 1 : at;
}

/** Drag a row by its grip: it follows the finger 1:1, the others make room, and on release it
 *  stays where it was dropped. The arrow keys move it one place on a keyboard. */
function dragToReorder(listEl, rowEl, handle, onDrop) {
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const rows = [...listEl.children];
    const from = rows.indexOf(rowEl);
    const rects = rows.map((r) => r.getBoundingClientRect());
    const size = rects[from].height;
    const startY = e.clientY;
    let to = from;
    rowEl.classList.add('dragging');
    listEl.classList.add('sorting');
    const move = (ev) => {
      const lo = rects[0].top - rects[from].top;
      const hi = rects[rects.length - 1].top - rects[from].top;
      const raw = ev.clientY - startY;
      const dy = Math.max(lo, Math.min(hi, raw));
      rowEl.style.transform = `translate3d(0, ${dy}px, 0)`;
      // Where it lands follows the finger, even past the first or last row.
      const mid = rects[from].top + size / 2 + raw;
      to = rects.findIndex((r) => mid < r.top + r.height / 2);
      if (to < 0) to = rects.length - 1;
      rows.forEach((r, i) => {
        if (i === from) return;
        const shift = from < to && i > from && i <= to ? -size : from > to && i >= to && i < from ? size : 0;
        r.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
      });
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      rows.forEach((r) => (r.style.transform = ''));
      rowEl.classList.remove('dragging');
      listEl.classList.remove('sorting');
      if (to !== from) onDrop(to);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
  handle.addEventListener('keydown', (e) => {
    const rows = [...listEl.children];
    const from = rows.indexOf(rowEl);
    const to = e.key === 'ArrowUp' ? from - 1 : e.key === 'ArrowDown' ? from + 1 : -1;
    if (to < 0 || to >= rows.length) return;
    e.preventDefault();
    onDrop(to, true);
  });
}

export function openCategories() {
  openSheet({
    title: 'Categories',
    build(body, sheet) {
      function list(focusId = null) {
        sheet.setTitle('Categories');
        const state = app.state;
        const active = listCategories(state, type);
        const archived = listCategories(state, type, { archived: true });
        const seg = segmented([['out', 'Spending'], ['in', 'Income']], type, (v) => { type = v; list(); }, 'Type');
        const listEl = h('div.rows.cat-list');
        for (const c of active) {
          const grip = h('button.icon-btn.grip', { type: 'button', aria: { label: `Reorder ${c.name}`, describedby: 'cat-reorder-help' } }, icon('grip'));
          const rowEl = h(
            'div.cat-row',
            { data: { id: c.id } },
            grip,
            h('button.row', { type: 'button', onclick: () => form(c), aria: { label: `Edit ${c.name}` } }, h('span.row-name', c.name), icon('chevron', 'icon dim')),
          );
          dragToReorder(listEl, rowEl, grip, (to, byKey) => {
            app.commit(moveCategory(app.state, c.id, targetIndex(app.state, c.id, to)), { rerender: false });
            list(byKey ? c.id : null);
          });
          listEl.append(rowEl);
        }
        const full = activeCount(state) >= MAX_ACTIVE;
        body.replaceChildren(
          ...[
            h('div.seg-wrap', seg.el),
            h('p.form-note', `${activeCount(state)} of ${MAX_ACTIVE} in use. Drag a grip to reorder.`),
            h('p.visually-hidden', { id: 'cat-reorder-help' }, 'Drag, or use the up and down arrow keys, to move it.'),
            listEl,
            full
              ? h('p.nothing', `${MAX_ACTIVE} is the most. Archive one to add another.`)
              : h('button.btn.secondary.wide.after-list', { type: 'button', onclick: () => form(null) }, 'Add category'),
            archived.length
              ? h(
                  'section.section',
                  sectionTitle('Archived'),
                  h(
                    'div.rows',
                    archived.map((c) =>
                      h(
                        'div.row.cat-archived',
                        h('span.row-name', c.name),
                        h('button.text-btn', { type: 'button', aria: { label: `Restore ${c.name}` }, onclick: () => restore(c) }, 'Restore'),
                      ),
                    ),
                  ),
                )
              : null,
          ].filter(Boolean),
        );
        closeButton(sheet);
        if (focusId) body.querySelector(`.cat-row[data-id="${CSS.escape(focusId)}"] .grip`)?.focus();
      }

      function restore(c) {
        const made = restoreCategory(app.state, c.id);
        if (!made.ok) return app.toast(made.reason, { kind: 'note' });
        app.commit(made.state, { rerender: false });
        list();
      }

      function form(cat) {
        sheet.setTitle(cat ? cat.name : type === 'out' ? 'New spending category' : 'New income category');
        const name = h('input', { type: 'text', maxLength: NAME_MAX, autocomplete: 'off', autocapitalize: 'words', value: cat?.name ?? '', autofocus: true });
        const error = h('p.form-error', { role: 'alert' });
        let saving = false;
        function save(e) {
          e.preventDefault();
          if (saving) return;
          const made = cat ? renameCategory(app.state, cat.id, name.value) : addCategory(app.state, { id: newId('c'), type, name: name.value });
          if (!made.ok) {
            error.textContent = made.reason;
            return name.focus();
          }
          saving = true;
          app.commit(made.state, { rerender: false });
          list();
        }
        const used = cat ? categoryInUse(app.state, cat.id) : false;
        const links = cat
          ? h(
              'div.sheet-links',
              h('button.text-btn', {
                type: 'button',
                onclick: () => {
                  const next = archiveCategory(app.state, cat.id);
                  if (next === app.state) return (error.textContent = 'Keep at least one category.');
                  app.commit(next, { rerender: false });
                  list();
                },
              }, 'Archive'),
              h('button.text-btn', {
                type: 'button',
                onclick: () => {
                  const made = deleteCategory(app.state, cat.id);
                  if (!made.ok) return (error.textContent = made.reason);
                  app.commit(made.state, { rerender: false });
                  list();
                },
              }, 'Delete'),
            )
          : null;
        const form = h(
          'form',
          { onsubmit: save, novalidate: true },
          h('div.fields.flush', field('Name', name)),
          cat ? h('p.form-note', used ? 'Used before, so it can be archived: it leaves the pickers and its limit goes, but its history stays.' : 'Never used, so it can be deleted.') : null,
          error,
          links,
        );
        body.replaceChildren(form);
        formButtons(sheet, form, cat ? 'Save' : 'Add', { cancelLabel: 'Back', onCancel: () => list() });
        name.focus();
      }

      list();
    },
  });
}

