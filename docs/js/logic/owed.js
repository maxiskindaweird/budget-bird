// Money owed (FEATURES-2.md §6). An owed item is a promise, not money: it never changes Total
// or Available to spend. Money moves only through entries:
//   - a split spend: the full amount leaves your balance; only your share (entry.share) counts
//     as spending. The rest becomes owed to you, one item per named person or one for all.
//   - paid back to you: money in (category Owed, owedId), never income.
//   - you pay what you owe: spending in the item's category (owedId), without the bird's check.
// An item's remaining amount is its amount less every entry that points at it.
import { isPositiveCents, divFloor, step } from './money.js';
import { OWED } from './categories.js';

export const MIN_PEOPLE = 2;
export const MAX_PEOPLE = 10;
export const PERSON_MAX = 40;

const owedOf = (state) => state.owed ?? [];

/** "Amy, Ben , ,Cat" → ['Amy', 'Ben', 'Cat'] */
export function parseNames(text) {
  return String(text ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
}

/**
 * Work out a split of `amount` cents. Either `people` (2–10, you included: equal shares, and
 * you take the odd cents) or `share` (your part, typed: 0 up to less than the amount). Shares
 * are in whole yen (or won) for a currency without cents.
 * Names, when given, say who owes: one item each (the rest shared equally, odd cents to the
 * first names), and the number of people follows them. Without names: one item for it all.
 * → { ok: true, share, people, owed: [{ person, amount }] } or { ok: false, reason }.
 */
export function planSplit(amount, { people = MIN_PEOPLE, share = null, names = [] } = {}) {
  if (!isPositiveCents(amount)) return { ok: false, reason: 'Enter an amount.' };
  const list = names.map((n) => n.trim()).filter(Boolean);
  if (list.some((n) => n.length > PERSON_MAX)) return { ok: false, reason: `Keep each name to ${PERSON_MAX} characters.` };
  if (list.length > MAX_PEOPLE - 1) return { ok: false, reason: `Split between ${MAX_PEOPLE} people at most.` };
  const n = list.length ? list.length + 1 : people;
  let mine;
  if (share !== null) {
    if (!(Number.isSafeInteger(share) && share >= 0 && share < amount)) return { ok: false, reason: 'Your share must be less than the amount.' };
    mine = share;
  } else {
    if (!(Number.isInteger(n) && n >= MIN_PEOPLE && n <= MAX_PEOPLE)) return { ok: false, reason: `Split between ${MIN_PEOPLE} and ${MAX_PEOPLE} people.` };
    mine = amount - divFloor(amount, n * step()) * step() * (n - 1);
  }
  const rest = amount - mine;
  if (!list.length) return { ok: true, share: mine, people: n, owed: [{ person: '', amount: rest }] };
  const each = divFloor(rest, list.length * step()) * step();
  let odd = rest - each * list.length;
  const owed = list
    .map((person) => {
      const add = Math.min(odd, step());
      odd -= add;
      return { person, amount: each + add };
    })
    .filter((o) => o.amount > 0);
  return { ok: true, share: mine, people: n, owed };
}

/** How much of an item is still owed. */
export function owedRemaining(state, item) {
  let paid = 0;
  for (const e of state.entries) if (e.owedId === item.id) paid += e.amount;
  return Math.max(0, item.amount - paid);
}

export const owedPaid = (state, item) => item.amount - owedRemaining(state, item);

/** Items still owed, each way, with what's left on each, oldest first. */
export function owedSummary(state) {
  const toYou = [];
  const youOwe = [];
  let toYouTotal = 0;
  let youOweTotal = 0;
  for (const item of owedOf(state)) {
    const left = owedRemaining(state, item);
    if (!left) continue;
    if (item.dir === 'in') {
      toYou.push({ item, left });
      toYouTotal += left;
    } else {
      youOwe.push({ item, left });
      youOweTotal += left;
    }
  }
  const byDate = (a, b) => (a.item.date === b.item.date ? a.item.createdAt - b.item.createdAt : a.item.date < b.item.date ? -1 : 1);
  return { toYou: toYou.sort(byDate), youOwe: youOwe.sort(byDate), toYouTotal, youOweTotal };
}

/** Who an item is for, in a row: the person, or what was split when nobody was named. */
export function owedLabel(state, item) {
  if (item.person) return item.person;
  const spend = item.entryId ? state.entries.find((e) => e.id === item.entryId) : null;
  return spend ? `${spend.name} (split)` : 'Split';
}

/**
 * Save a split spend: the entry with your share, and its owed items.
 * ids: { owedIds: [...] (one per item), createdAt }.
 */
export function addSplitSpend(state, entry, split, { owedIds, createdAt }) {
  const items = split.owed.map((o, i) => ({ id: owedIds[i], dir: 'in', person: o.person, amount: o.amount, date: entry.date, entryId: entry.id, note: '', createdAt }));
  return { ...state, entries: [...state.entries, { ...entry, share: split.share }], owed: [...owedOf(state), ...items] };
}

/** Items made by this split spend. */
export const splitItems = (state, entryId) => owedOf(state).filter((o) => o.entryId === entryId);

/** Can the split on this spend still change? Not once anyone has paid some back. */
export const splitLocked = (state, entryId) => splitItems(state, entryId).some((o) => owedPaid(state, o) > 0);

/**
 * Edit a spend, setting its split (or removing it with split = null). Refused if someone has
 * already paid back part of it: then only the rest of the entry can change.
 */
export function updateSplitSpend(state, entry, split, { owedIds, createdAt }) {
  const old = splitItems(state, entry.id);
  if (splitLocked(state, entry.id)) {
    const was = state.entries.find((e) => e.id === entry.id);
    const sameAmount = was && was.amount === entry.amount;
    if (!sameAmount) return { ok: false, reason: 'Someone has paid some back, so the amount can’t change.' };
    return { ok: true, state: { ...state, entries: state.entries.map((e) => (e.id === entry.id ? { ...entry, share: was.share } : e)) } };
  }
  const keep = owedOf(state).filter((o) => o.entryId !== entry.id);
  const { share: _drop, ...plain } = entry;
  if (!split) {
    return { ok: true, state: { ...state, entries: state.entries.map((e) => (e.id === entry.id ? plain : e)), owed: keep } };
  }
  const items = split.owed.map((o, i) => ({ id: owedIds[i], dir: 'in', person: o.person, amount: o.amount, date: entry.date, entryId: entry.id, note: old[i]?.note ?? '', createdAt }));
  return { ok: true, state: { ...state, entries: state.entries.map((e) => (e.id === entry.id ? { ...plain, share: split.share } : e)), owed: [...keep, ...items] } };
}

/** "I owe someone": a person, an amount and a category. */
export function addOwe(state, { id, person, amount, categoryId, date, note = '', createdAt }) {
  const who = String(person ?? '').trim();
  if (!who) return { ok: false, reason: 'Enter who you owe.' };
  if (who.length > PERSON_MAX) return { ok: false, reason: `Keep the name to ${PERSON_MAX} characters.` };
  if (!isPositiveCents(amount)) return { ok: false, reason: 'Enter an amount.' };
  const item = { id, dir: 'out', person: who, amount, categoryId, date, note, createdAt };
  return { ok: true, state: { ...state, owed: [...owedOf(state), item] } };
}

/** Change an item: the person and note always; the amount (never below what's been paid) and,
 *  for what you owe, the category. A split's amounts change by editing the spend instead. */
export function updateOwed(state, next) {
  const item = owedOf(state).find((o) => o.id === next.id);
  if (!item) return { ok: false, reason: 'This was deleted.' };
  const who = String(next.person ?? '').trim();
  if (item.dir === 'out' && !who) return { ok: false, reason: 'Enter who you owe.' };
  if (who.length > PERSON_MAX) return { ok: false, reason: `Keep the name to ${PERSON_MAX} characters.` };
  const amount = item.entryId ? item.amount : next.amount;
  if (!isPositiveCents(amount)) return { ok: false, reason: 'Enter an amount.' };
  if (amount < owedPaid(state, item)) return { ok: false, reason: 'That’s less than has been paid already.' };
  const merged = { ...item, person: who, amount, note: next.note ?? item.note ?? '' };
  if (item.dir === 'out' && next.categoryId) merged.categoryId = next.categoryId;
  return { ok: true, state: { ...state, owed: owedOf(state).map((o) => (o.id === item.id ? merged : o)) } };
}

/**
 * Pay some or all of an item. Owed to you: money comes in (raises the balance, not income).
 * You owe: spending in the item's category. → { ok, state, entry } or { ok: false, reason }.
 */
export function payOwed(state, itemId, amount, { id, date, createdAt }) {
  const item = owedOf(state).find((o) => o.id === itemId);
  if (!item) return { ok: false, reason: 'This was deleted.' };
  const left = owedRemaining(state, item);
  if (!isPositiveCents(amount)) return { ok: false, reason: 'Enter an amount.' };
  if (amount > left) return { ok: false, reason: 'That’s more than is owed.' };
  const entry =
    item.dir === 'in'
      ? { id, type: 'in', name: item.person ? `${item.person} paid back` : 'Paid back', amount, categoryId: OWED, date, note: '', createdAt, owedId: item.id }
      : { id, type: 'out', name: `Paid ${item.person}`, amount, categoryId: item.categoryId, date, note: '', createdAt, owedId: item.id };
  return { ok: true, entry, state: { ...state, entries: [...state.entries, entry] } };
}

/**
 * Delete an item and the payments made against it. If it came from a split, you've covered
 * that part yourself: it moves into your share (and the entry stops being a split once
 * nothing is owed on it). → { state, removed: { item, entries, spend } } for Undo.
 */
export function deleteOwed(state, itemId) {
  const item = owedOf(state).find((o) => o.id === itemId);
  if (!item) return { state, removed: null };
  const entries = state.entries.filter((e) => e.owedId === itemId);
  let list = state.entries.filter((e) => e.owedId !== itemId);
  const spend = item.entryId ? state.entries.find((e) => e.id === item.entryId) : null;
  const owed = owedOf(state).filter((o) => o.id !== itemId);
  if (spend) {
    const share = Math.min(spend.amount, (spend.share ?? spend.amount) + item.amount);
    const stillSplit = owed.some((o) => o.entryId === spend.id);
    const { share: _drop, ...plain } = spend;
    list = list.map((e) => (e.id === spend.id ? (stillSplit || share < spend.amount ? { ...plain, share } : plain) : e));
  }
  return { state: { ...state, entries: list, owed }, removed: { item, entries, spend } };
}

/** Undo deleteOwed exactly: the item, its payments, and the spend's share as it was. */
export function restoreOwed(state, { item, entries, spend }) {
  if (owedOf(state).some((o) => o.id === item.id)) return state;
  const have = new Set(state.entries.map((e) => e.id));
  let list = [...state.entries, ...entries.filter((e) => !have.has(e.id))];
  if (spend) list = list.map((e) => (e.id === spend.id ? spend : e));
  return { ...state, entries: list, owed: [...owedOf(state), item] };
}
