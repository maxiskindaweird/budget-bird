// Settings: the last backup with Back up now at the top, then appearance; then switches (sounds,
// the bird, the over-budget check, hide amounts, Face ID, the icon badge); then the money set-up
// rows (month start, currency, quick spends, categories, money owed); then Get
// started, CSV and, on its own line, reset and Privacy. Done sits in the dock above the tabs (as on Money
// owed), or any tab leaves. Rows that open a list show a down chevron; rows that open a place, a
// right one.
import { h, append, icon } from '../dom.js';
import { app } from '../ctx.js';
import { row, sectionTitle, summary } from '../ui.js';
import { iconSwap, swapText, shake, MS } from '../motion.js';
import { openSheet } from '../sheet.js';
import { saveFile } from '../platform.js';
import { setSettings, setUi, MAX_PRESETS } from '../logic/actions.js';
import { openQuickSpends } from '../sheets/preset.js';
import { openCategories } from '../sheets/categories.js';
import { defaultState, currencyOf } from '../logic/state.js';
import { exportBackup, planImport, recordCounts, importChanges, describeChanges } from '../logic/backup.js';
import { toCSV } from '../logic/csv.js';
import { resetAll } from '../logic/store.js';
import { formatShort, todayISO } from '../logic/dates.js';
import { formatMoney, currencySymbol, symbolIn } from '../logic/money.js';
import { currencyList, currencyName } from '../logic/currency.js';
import { activeCount } from '../logic/categories.js';
import { owedSummary } from '../logic/owed.js';
import { backupFileName, BACKUP_AFTER_DAYS } from '../logic/reminders.js';
import { createLock, checkLock, canLock } from '../lock.js';
import { allowBadge, updateBadge } from '../badge.js';

const THEMES = [
  ['budget-bird', 'Budget Bird'],
  ['apple-dark', 'Apple Dark'],
  ['harbour-night', 'Harbour Night'],
];
let backupNote = { text: '', error: false };

const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

export function themeTiles(current) {
  return h(
    'div.theme-tiles',
    { role: 'group', aria: { label: 'Theme' } },
    THEMES.map(([id, name]) =>
      h(
        'button.theme-tile',
        { type: 'button', aria: { pressed: String(current === id) }, onclick: () => app.commit(setSettings(app.state, { theme: id })) },
        h(
          'span.tile-preview',
          { data: { theme: id }, aria: { hidden: 'true' } },
          h('span.tile-figure', currencySymbol().symbol),
          h('span.tile-bar', h('span.tile-bar-fill')),
          h('span.tile-action'),
          // The chosen theme's check appears (an icon swap) as the old one's goes.
          iconSwap(`theme:${id}`, current === id, (on) => (on ? icon('check', 'icon') : null), 'tile-check'),
        ),
        h('span.tile-name', name),
      ),
    ),
  );
}

/** A switch that saves at once. The page isn't redrawn, so the thumb slides and any icon swaps
 *  on the element the finger touched. */
export function settingSwitch(id, key, on, stateIcon) {
  const el = h('input.switch', { type: 'checkbox', role: 'switch', checked: on, id });
  el.addEventListener('change', () => {
    stateIcon?.setState(el.checked);
    app.commit(setSettings(app.state, { [key]: el.checked }), { rerender: false });
  });
  return el;
}

/** Sounds and Bird flights, each with its state as an icon beside the switch (an icon swap). */
export function soundAndFlights(state, prefix = 'set') {
  const soundIcon = iconSwap(`${prefix}:sound`, state.settings.sound, (on) => icon(on ? 'sound' : 'sound-off'), 'dim');
  const birdIcon = iconSwap(`${prefix}:flights`, state.settings.flights !== false, (on) => icon(on ? 'bird' : 'bird-off'), 'dim');
  const sound = settingSwitch(`${prefix}-sound`, 'sound', state.settings.sound, soundIcon);
  const flights = settingSwitch(`${prefix}-flights`, 'flights', state.settings.flights !== false, birdIcon);
  return [
    h('div.field', h('label.wide', { htmlFor: `${prefix}-sound` }, 'Sounds'), soundIcon, sound),
    h('div.field', h('label.wide', { htmlFor: `${prefix}-flights` }, 'Bird flights'), birdIcon, flights),
  ];
}

/** Every currency, by name: "Hong Kong Dollar (HK$)", "Swiss Franc (CHF)". */
export function currencySelect(current, id) {
  const el = h('select', { id });
  for (const c of currencyList(current)) {
    el.append(h('option', { value: c.code }, `${c.name} (${symbolIn(c.code)})`));
  }
  el.value = current;
  return el;
}

/** Hide amounts: on, every figure reads $•••• each time the app opens or comes back. */
export function hideSwitch(state, prefix = 'set') {
  const el = settingSwitch(`${prefix}-hide`, 'hideAmounts', state.settings.hideAmounts === true);
  return h('div.field', h('label.wide', { htmlFor: el.id }, 'Hide amounts when opening'), el);
}

/** Lock with Face ID. On: make a passkey (from this tap). Off: only after one good unlock. */
export function lockSwitch(state, prefix = 'set') {
  const on = Boolean(state.settings.lock);
  const el = h('input.switch', { type: 'checkbox', role: 'switch', checked: on, id: `${prefix}-lock`, disabled: !canLock() && !on });
  const note = h('p.field-note', { role: 'status' }, canLock() || on ? 'Your data isn’t encrypted. It only stops others using it.' : 'Face ID isn’t available in this browser.');
  let busy = false;
  el.addEventListener('change', async () => {
    if (busy) return;
    busy = true;
    const want = el.checked;
    el.checked = !want; // stays as it was until Face ID agrees
    if (want) {
      const made = await createLock();
      if (made.ok) {
        el.checked = true;
        app.commit(setSettings(app.state, { lock: made.lock }), { rerender: false });
      } else if (made.reason) note.textContent = made.reason;
    } else if (await checkLock(app.state.settings.lock)) {
      el.checked = false;
      app.commit(setSettings(app.state, { lock: null }), { rerender: false });
    } else {
      note.textContent = 'Unlock with Face ID to turn the lock off.';
      shake(el);
    }
    busy = false;
  });
  return [h('div.field', h('label.wide', { htmlFor: el.id }, 'Lock with Face ID'), el), note];
}

/** The app icon badge: asks for notification permission from this tap. Refused: back off. */
function badgeSwitch(state) {
  const el = h('input.switch', { type: 'checkbox', role: 'switch', checked: state.settings.badge === true, id: 'set-badge' });
  const note = h('p.field-note', { role: 'status' }, 'Bills overdue or due soon. It can be a day out of date.');
  el.addEventListener('change', async () => {
    if (!el.checked) {
      const next = setSettings(app.state, { badge: false });
      app.commit(next, { rerender: false });
      return updateBadge(next, app.today);
    }
    if (await allowBadge()) {
      const next = setSettings(app.state, { badge: true });
      app.commit(next, { rerender: false });
      return updateBadge(next, app.today);
    }
    el.checked = false;
    note.textContent = 'Allow notifications for Budget Bird in iPhone Settings.';
  });
  return [h('div.field', h('label.wide', { htmlFor: 'set-badge' }, 'Icon badge'), el), note];
}

/** The switches: how the app sounds and moves, then privacy (hide amounts, Face ID, the badge). */
function generalCard(state) {
  const ask = settingSwitch('set-ask', 'askOver', state.settings.askOver !== false);
  return h(
    'div.card.settings-card',
    soundAndFlights(state),
    h('div.field', h('label.wide', { htmlFor: 'set-ask' }, 'Ask before going over budget'), ask),
    hideSwitch(state),
    lockSwitch(state),
    badgeSwitch(state),
  );
}

const linkEnd = (text) => h('span.row-end', h('span.row-figure.dim', text), icon('chevron', 'icon dim'));

/** A row that picks from a list: the native select, invisible, covers the row, so a tap opens
 *  the phone's own picker; the row shows the choice and a down chevron. */
function selectRow(label, select, shown) {
  return h(
    'div.row.select-row',
    h('label.row-name', { htmlFor: select.id }, label),
    h('span.select-wrap', select, h('span.row-end', { aria: { hidden: 'true' } }, h('span.select-value', shown), icon('chevron', 'icon dim select-chevron'))),
  );
}

/** Month start and currency, then quick spends, categories and money owed. Fix my balance is a
 *  tap on Total (with its chevron) on Home: a row here would push the page past 1,350px. */
function listsSection(state) {
  const spends = state.presets.filter((p) => p.type === 'out');
  const owed = owedSummary(state);
  const start = h('select', { id: 'set-start' });
  for (let d = 1; d <= 31; d++) start.append(h('option', { value: String(d) }, ordinal(d)));
  start.value = String(state.settings.monthStartDay);
  start.addEventListener('change', () => app.commit(setSettings(app.state, { monthStartDay: Number(start.value) })));
  // The list names each currency with its symbol; the row shows the name alone, so it fits.
  const currency = currencySelect(currencyOf(state), 'set-currency');
  // Saying it only when it changes keeps the page short: the numbers stay, the symbol changes.
  currency.addEventListener('change', () => {
    if (app.commit(setSettings(app.state, { currency: currency.value }))) app.toast(`Now in ${currencyName(currency.value)}. Amounts weren’t converted.`);
  });
  return h(
    'section.section',
    h(
      'div.rows',
      selectRow('Month starts on', start, ordinal(state.settings.monthStartDay)),
      selectRow('Currency', currency, currencyName(currencyOf(state))),
      row('Quick spends', linkEnd(`${spends.length} of ${MAX_PRESETS}`), { onclick: openQuickSpends, label: 'Edit quick spends' }),
      row('Categories', linkEnd(String(activeCount(state))), { onclick: openCategories, label: 'Edit categories' }),
      row('Money owed', linkEnd(owed.toYouTotal || owed.youOweTotal ? formatMoney(owed.toYouTotal - owed.youOweTotal, { compact: true, sign: 'auto' }) : 'None'), {
        onclick: () => app.go('owed', { push: true }),
        label: 'Money owed',
      }),
    ),
  );
}

/** Back up now: the share sheet on iPhone (Save to Files), a download elsewhere. The time is
 *  kept only once the file has gone: cancelling the share sheet changes nothing. */
export async function backUpNow() {
  const now = Date.now();
  const ok = await saveFile(backupFileName(todayISO()), exportBackup(app.state, now), 'application/json');
  if (!ok) return;
  backupNote = { text: '', error: false };
  app.commit(setUi(app.state, { lastBackupAt: now }));
  // "Back up now" says "Backed up" for a moment, and the toast's check draws itself.
  const btn = document.querySelector('section[data-page=settings] [data-backup]');
  if (btn) swapText(btn, 'Backed up', { revertAfter: MS.revert });
  app.toast('Backed up.', { check: true });
}

function backupCard(state) {
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    const plan = planImport(app.state, await f.text());
    if (!plan.ok) {
      // Refused: say why, and Import shakes (no sound).
      backupNote = { text: plan.reason, error: true };
      app.refresh();
      return shake(document.querySelector('section[data-page=settings] [data-import]'));
    }
    backupNote = { text: '', error: false };
    app.refresh();
    confirmImport(plan);
  });
  const note = h(backupNote.error ? 'p.form-error' : 'p.form-note', { role: 'status' }, backupNote.text);
  return h(
    'div.backup-actions',
    h(
      'div.sheet-actions.two.flush-top',
      h('button.btn.secondary', { type: 'button', data: { import: '' }, onclick: () => file.click() }, 'Import backup'),
      h('button.btn.primary', { type: 'button', data: { backup: '' }, onclick: backUpNow }, 'Back up now'),
    ),
    note,
    file,
  );
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const countText = ({ entries, goals, bills }) =>
  `${plural(entries, 'entry', 'entries')}, ${plural(goals, 'goal', 'goals')} and ${plural(bills, 'bill', 'bills')}`;
const lastBackupText = (at) => (at ? formatShort(todayISO(new Date(at)), app.today) : 'Never');

/** Before an import replaces anything: when the backup was made, what it holds, what it changes. */
function confirmImport(plan) {
  const c = recordCounts(plan.state);
  openSheet({
    title: 'Import this backup?',
    build(body, sheet) {
      body.append(
        h(
          'div.rows',
          row('Backed up', plan.exportedAt ? lastBackupText(plan.exportedAt) : 'Unknown'),
          row('Holds', countText(c)),
        ),
        h('p.sheet-text', describeChanges(importChanges(app.state, plan.state))),
      );
      sheet.setFoot(
        h('button.btn.secondary', { type: 'button', onclick: () => sheet.close() }, 'Cancel'),
        h(
          'button.btn.primary',
          {
            type: 'button',
            onclick: () => {
              sheet.close();
              app.replaceState(plan.state);
              app.toast('Backup imported.', { check: true });
            },
          },
          'Import',
        ),
      );
    },
  });
}

function confirmReset() {
  const at = app.state.ui.lastBackupAt;
  // A backup two weeks old or more (or none) makes Back up first a full button, not a link.
  const stale = !at || Date.now() - at >= BACKUP_AFTER_DAYS * 864e5;
  openSheet({
    title: 'Reset all data?',
    build(body, sheet) {
      const backUp = () => {
        sheet.close();
        backUpNow();
      };
      body.append(
        h('p.sheet-text', `This removes ${countText(recordCounts(app.state))} from this device, and every setting.`),
        h('div.rows', row('Last backup', lastBackupText(at))),
        stale
          ? h('div.after-list', h('button.btn.secondary.wide', { type: 'button', onclick: backUp }, 'Back up first'))
          : h('div.sheet-links', h('button.text-btn', { type: 'button', onclick: backUp }, 'Back up first')),
      );
      sheet.setFoot(
        h('button.btn.secondary', { type: 'button', onclick: () => sheet.close() }, 'Cancel'),
        h(
          'button.btn.secondary.strong',
          {
            type: 'button',
            onclick: () => {
              sheet.close();
              resetAll(localStorage);
              backupNote = { text: '', error: false };
              app.replaceState(defaultState());
              app.go('home');
            },
          },
          'Reset all data',
        ),
      );
    },
  });
}

/** Last backup at the top, with Back up now: the one thing in Settings worth reading every time. */
function backupSummary(state) {
  return h(
    'div.backup-top',
    // Two rows: they also keep Back up now out of the top quarter of the screen.
    summary({ label: 'Last backup', figure: lastBackupText(state.ui.lastBackupAt), rows: [row('Kept on', 'This device only'), row('Entries', String(state.entries.length))] }),
    backupCard(state),
  );
}

export function render(root) {
  const state = app.state;
  root.replaceChildren();
  append(
    root,
    backupSummary(state),
    // The tiles and the switches show what they are, so they go without headings (it keeps the
    // page under 1,350px).
    h('section.section', themeTiles(state.settings.theme)),
    h('section.section', generalCard(state)),
    listsSection(state),
    h(
      'section.section.settings-end',
      h(
        'div.settings-links',
        h('button.text-btn', { type: 'button', onclick: () => app.open.setup?.() }, 'Get started'),
        h('button.text-btn', { type: 'button', onclick: () => saveFile(`budget-bird-${todayISO()}.csv`, toCSV(app.state), 'text/csv') }, 'Export CSV'),
      ),
      // Reset on its own line, away from the everyday links; Privacy (a page beside the app, so
      // a link) closes the page opposite it, which keeps Settings under 1,350px.
      h(
        'div.settings-links.reset-line',
        h('button.text-btn.strong', { type: 'button', onclick: confirmReset }, 'Reset all data'),
        h('a.text-btn', { href: './privacy.html' }, 'Privacy'),
      ),
    ),
  );
  app.setDock(h('button.btn.primary.wide', { type: 'button', onclick: () => app.leaveSettings() }, 'Done'));
}

app.open.backup = backUpNow;
