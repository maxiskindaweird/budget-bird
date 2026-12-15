// The bird checks when spending takes a category over its limit (QUICK-SPEND-AND-BIRD-CHECK.md
// §2, revised by Max on 2026-12-15): it asks only on the entry that first crosses the limit in
// the budget month, and says what happened in plain facts, because most entries are logged
// after paying. Once a category is over, later entries save at once. Integer cents only.
import { spentByCategory, spendOf } from './ledger.js';
import { inBudgetMonth } from './budgetMonth.js';

/**
 * Would saving `entry` take its category from within its limit to over it in budget month `bm`?
 * `before` is the entry as it was, when editing (an edit asks only if it adds spending there).
 * → null, or { categoryId, limit, spent (after the save), over (cents past the limit) }.
 * Never for income, goal money or a bill payment, a category without a limit, or a category
 * that is already over.
 */
export function overCheck(state, bm, entry, before = null) {
  if (entry.type !== 'out' || entry.billId || entry.owedId) return null;
  const limit = state.budgets.find((b) => b.categoryId === entry.categoryId)?.limit;
  if (!(limit > 0)) return null;
  const counts = (e) => (e && e.categoryId === entry.categoryId && inBudgetMonth(bm, e.date) ? spendOf(e) : 0);
  const added = counts(entry) - counts(before);
  if (added <= 0) return null;
  const now = spentByCategory(state.entries, bm)[entry.categoryId] || 0;
  if (now > limit) return null; // already over: it asked when it crossed
  const spent = now + added;
  if (spent <= limit) return null;
  return { categoryId: entry.categoryId, limit, spent, over: spent - limit };
}

/** What the bird says: plain facts, never a question about a purchase that may be paid already. */
export const MESSAGES = [
  'That puts {category} {over} over.',
  '{name} takes {category} {over} over its limit.',
  '{amount} on {name} puts {category} {over} over.',
  'With {name}, {category} goes {over} over.',
  'That makes {category} {over} over this month.',
];

/** A message index at random, never `prev` again. `rand` returns [0, 1), so tests can seed it. */
export function pickMessage(prev = null, rand = Math.random) {
  const n = MESSAGES.length;
  if (prev === null || prev < 0 || prev >= n) return Math.min(n - 1, Math.floor(rand() * n));
  const i = Math.min(n - 2, Math.floor(rand() * (n - 1)));
  return i >= prev ? i + 1 : i;
}

/**
 * Fill a message: { amount, name, category, over } are already-formatted text. With no name of
 * its own (it would only repeat the category: "Food puts Food over") it says "this" instead.
 */
export function fillMessage(index, words) {
  return MESSAGES[index].replace(/\{(amount|name|category|over)\}/g, (_, k, at, text) => {
    if (k !== 'name' || words.name) return words[k];
    return at === 0 || /[.?!] $/.test(text.slice(0, at)) ? 'This' : 'this';
  });
}
