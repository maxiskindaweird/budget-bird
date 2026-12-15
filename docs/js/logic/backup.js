// Backups: export the whole save; import only after checking all of it, and refuse
// an import that would drop anything already on this device.
import { validateState } from './state.js';
import { goalSaved } from './ledger.js';
import { allCategories } from './categories.js';

export const BACKUP_APP = 'budget-bird';

export function exportBackup(state, exportedAt) {
  return JSON.stringify({ app: BACKUP_APP, version: state.version, exportedAt, state }, null, 2);
}

const COLLECTIONS = [
  ['entries', 'entry', 'entries'],
  ['goals', 'goal', 'goals'],
  ['goalMoves', 'goal move', 'goal moves'],
  ['bills', 'bill', 'bills'],
  ['presets', 'quick spend', 'quick spends'],
  ['owed', 'owed item', 'owed items'],
];

const list = (s, key) => s[key] ?? [];
const isEmpty = (s) => COLLECTIONS.every(([k]) => list(s, k).length === 0) && s.budgets.length === 0;

/** What the device has that the backup lacks. */
export function wouldDrop(current, incoming) {
  const lost = [];
  for (const [key, one, many] of COLLECTIONS) {
    const ids = new Set(list(incoming, key).map((x) => x.id));
    const n = list(current, key).filter((x) => !ids.has(x.id)).length;
    if (n) lost.push(`${n} ${n === 1 ? one : many}`);
  }
  const cats = new Set(allCategories(incoming).map((c) => c.id));
  const nCats = allCategories(current).filter((c) => !cats.has(c.id)).length;
  if (nCats) lost.push(`${nCats} ${nCats === 1 ? 'category' : 'categories'}`);
  const limits = new Set(incoming.budgets.map((b) => b.categoryId));
  const nLimits = current.budgets.filter((b) => !limits.has(b.categoryId)).length;
  if (nLimits) lost.push(`${nLimits} ${nLimits === 1 ? 'limit' : 'limits'}`);
  for (const g of current.goals) {
    const inGoal = incoming.goals.find((x) => x.id === g.id);
    if (inGoal && goalSaved(incoming, g.id) < goalSaved(current, g.id)) lost.push(`money in ${g.name}`);
  }
  return lost;
}

/**
 * Check a backup file completely. Returns { ok: true, state } or { ok: false, reason }.
 * Nothing is changed here; the caller saves the returned state only when ok.
 */
export function planImport(current, text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'This file isn’t a Budget Bird backup.' };
  }
  if (!data || data.app !== BACKUP_APP || typeof data.state !== 'object') {
    return { ok: false, reason: 'This file isn’t a Budget Bird backup.' };
  }
  const errors = validateState(data.state);
  if (errors.length) {
    return { ok: false, reason: 'This backup is damaged, so nothing was changed.', errors };
  }
  // The Face ID lock belongs to this phone (its passkey lives here), so it never comes from a file.
  const settings = { ...data.state.settings };
  if (current.settings.lock) settings.lock = current.settings.lock;
  else if ('lock' in settings) settings.lock = null;
  const incoming = { ...data.state, settings };
  if (!isEmpty(current)) {
    const lost = wouldDrop(current, incoming);
    if (lost.length) {
      return {
        ok: false,
        reason: `This backup is missing ${joinList(lost)} that ${isSingular(lost) ? 'is' : 'are'} on this device. Nothing was changed. To use this backup, reset this device first.`,
        lost,
      };
    }
  }
  return { ok: true, state: incoming, exportedAt: Number.isFinite(data.exportedAt) ? data.exportedAt : null };
}

/** How many entries, goals and bills a save holds, for the import and reset sheets. */
export function recordCounts(s) {
  return { entries: list(s, 'entries').length, goals: list(s, 'goals').length, bills: list(s, 'bills').length };
}

/**
 * What an import would change, said plainly before it happens: the records it adds, the ones
 * this device has edited since the backup (they go back to the backup's), and whether the
 * settings differ. → { added: ['12 entries'], changed: ['1 goal'], settings: true }
 */
export function importChanges(current, incoming) {
  const added = [];
  const changed = [];
  for (const [key, one, many] of COLLECTIONS) {
    const here = new Map(list(current, key).map((x) => [x.id, JSON.stringify(x)]));
    let a = 0;
    let c = 0;
    for (const x of list(incoming, key)) {
      if (!here.has(x.id)) a++;
      else if (here.get(x.id) !== JSON.stringify(x)) c++;
    }
    if (a) added.push(`${a} ${a === 1 ? one : many}`);
    if (c) changed.push(`${c} ${c === 1 ? one : many}`);
  }
  const limits = new Map(current.budgets.map((b) => [b.categoryId, b.limit]));
  const nLimits = incoming.budgets.filter((b) => limits.get(b.categoryId) !== b.limit).length;
  if (nLimits) changed.push(`${nLimits} ${nLimits === 1 ? 'limit' : 'limits'}`);
  return { added, changed, settings: JSON.stringify(current.settings) !== JSON.stringify(incoming.settings) };
}

/** The import sheet's words for importChanges(). */
export function describeChanges({ added, changed, settings }) {
  const parts = [];
  if (added.length) parts.push(`It adds ${joinList(added)}.`);
  const one = changed.length === 1 && /^1 /.test(changed[0]);
  if (changed.length) parts.push(`${cap(joinList(changed))} edited on this device ${one ? 'goes' : 'go'} back to how the backup has ${one ? 'it' : 'them'}.`);
  if (settings) parts.push('Settings change to the backup’s.');
  return parts.length ? parts.join(' ') : 'This device already has everything in this backup.';
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const isSingular = (lost) => lost.length === 1 && (/^1 /.test(lost[0]) || lost[0].startsWith('money'));

function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
