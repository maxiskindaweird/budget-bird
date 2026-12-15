// The monthly review (MONTHLY-REVIEW.md): the budget month that just ended, worked out from the
// records every time. Spending counts as it does for limits (your share of a split; a bill marked
// paid under its own category) but leaves out balance fixes, goal money, repayments and money owed.
import { parseISO, shiftMonth } from './dates.js';
import { budgetMonthFor, shiftBudgetMonth, inBudgetMonth } from './budgetMonth.js';
import { ADJUST, categoryName } from './categories.js';

/** It opens by itself only for a month with at least this many spending entries. */
export const MIN_ENTRIES = 5;
/** The donut shows this many categories, then Other. */
export const TOP = 5;
/** A category under this share (percent) joins Other. */
export const SMALL = 3;

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What an entry adds to the review: spending that is yours, and none of the money that only moves around. */
export const reviewSpendOf = (e) => (e.type === 'out' && e.categoryId !== ADJUST && !e.owedId ? (e.share ?? e.amount) : 0);

/** The ui.alertsShown key that marks a month's review as shown. */
export const reviewKey = (bm) => `review|${bm.start}`;

/** The month a budget month is named after: the one it mostly covers (as on Trends). */
function namedMonth(bm) {
  const a = parseISO(bm.start);
  return a.d <= 15 ? [a.y, a.m] : shiftMonth(a.y, a.m, 1);
}

/** "November", or "November 2025" when it isn't this year. */
export function reviewTitle(bm, today) {
  const [y, m] = namedMonth(bm);
  return y === parseISO(today).y ? FULL_MONTHS[m - 1] : `${FULL_MONTHS[m - 1]} ${y}`;
}

/** Spending per category and the number of spending entries in a budget month. */
function spending(state, bm) {
  const byCat = new Map();
  let count = 0;
  for (const e of state.entries) {
    if (!inBudgetMonth(bm, e.date)) continue;
    const s = reviewSpendOf(e);
    if (!s) continue;
    count++;
    byCat.set(e.categoryId, (byCat.get(e.categoryId) || 0) + s);
  }
  return { byCat, count };
}

/** "Fun", "Fun and Transport", "Fun, Transport and Food". */
export function joinNames(names) {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The lines the bird can say, by outcome. One category over reads in the singular. */
export const MESSAGES = {
  held: ['Every category stayed under its limit. Nice work.', 'Nothing went over this month. I’m proud of you.', 'All limits held. Same again next month?'],
  over: [
    (list) => `${list} went over this month.`,
    (list, one) => `We went over on ${list}. Want to look at ${one ? 'that limit' : 'those limits'}?`,
    (list, one) => `${list} ran past ${one ? 'its limit' : 'their limits'}. Next month’s a fresh start.`,
  ],
};

/** A small integer hash, so a month's line looks random but is the same every time it opens. */
function hash(n) {
  let x = (n ^ 0x5bd1e995) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
}
const EPOCH = 2000 * 12;

/**
 * Which of the three lines a month gets. From a fixed start, each month takes one of the two
 * lines the month before didn't, chosen by the hash: so a line never repeats from one month to
 * the next, and opening a review again shows the same line.
 */
export function messageIndex(bm) {
  const [y, m] = namedMonth(bm);
  const n = Math.max(EPOCH, y * 12 + m - 1);
  let i = hash(EPOCH) % 3;
  for (let k = EPOCH + 1; k <= n; k++) i = (i + 1 + (hash(k) % 2)) % 3;
  return i;
}

/**
 * Everything the review shows for one budget month.
 * slices: the top 5 categories (each at least 3% of the total), then Other for the rest; each
 * with its share, its start and sweep in degrees (they add up to 360), and its colour (0–4,
 * Other 5). A category of your own called Other joins the Other slice.
 * overspent: every category with a limit that ended above it, biggest first.
 */
export function monthReview(state, bm) {
  const { byCat, count } = spending(state, bm);
  const limits = new Map(state.budgets.map((b) => [b.categoryId, b.limit]));
  const cats = [...byCat]
    .map(([id, amount]) => {
      const limit = limits.get(id);
      return { id, name: categoryName(id, state), amount, over: limit !== undefined && amount > limit ? amount - limit : 0 };
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const total = cats.reduce((t, c) => t + c.amount, 0);

  const isOther = (c) => c.name.trim().toLowerCase() === 'other';
  const shown = [];
  let rest = 0;
  for (const c of cats) {
    if (!isOther(c) && shown.length < TOP && c.amount * 100 >= SMALL * total) shown.push({ ...c, other: false });
    else rest += c.amount;
  }
  if (rest) shown.push({ id: null, name: 'Other', amount: rest, over: 0, other: true });

  let at = 0;
  const slices = shown.map((s, i) => {
    const last = i === shown.length - 1;
    const sweep = last ? 360 - at : (s.amount / total) * 360;
    const slice = { ...s, share: total ? s.amount / total : 0, start: at, sweep, color: s.other ? 5 : i };
    at += sweep;
    return slice;
  });

  const overspent = cats.filter((c) => c.over > 0);
  const top = slices.find((s) => !s.other) ?? slices[0] ?? null;
  return {
    bm,
    count,
    total,
    slices,
    overspent,
    biggest: top ? { name: top.name, percent: Math.round(top.share * 100) } : null,
    outcome: overspent.length ? 'over' : 'held',
  };
}

/** What the bird says about a review. */
export function reviewMessage(review) {
  const i = messageIndex(review.bm);
  if (review.outcome === 'held') return MESSAGES.held[i];
  const names = review.overspent.map((c) => c.name);
  return MESSAGES.over[i](joinNames(names), names.length === 1);
}

/** The budget month that ended most recently. */
export const lastMonth = (state, today) => shiftBudgetMonth(budgetMonthFor(today, state.settings.monthStartDay), -1);

/**
 * The review to open by itself on this launch, or null: the month that just ended, once, and
 * only if it had 5 or more spending entries.
 */
export function reviewDue(state, today) {
  const bm = lastMonth(state, today);
  if (state.ui.alertsShown.includes(reviewKey(bm))) return null;
  return spending(state, bm).count >= MIN_ENTRIES ? bm : null;
}

/** Mark a month's review as shown, so it doesn't open by itself again. */
export function markReviewed(state, bm) {
  const key = reviewKey(bm);
  if (state.ui.alertsShown.includes(key)) return state;
  return { ...state, ui: { ...state.ui, alertsShown: [...state.ui.alertsShown, key] } };
}

/** Every budget month that has ended and had spending, newest first, with its total. */
export function reviewMonths(state, today) {
  const dates = state.entries.filter((e) => reviewSpendOf(e) > 0).map((e) => e.date);
  if (!dates.length) return [];
  const first = dates.reduce((a, b) => (b < a ? b : a));
  const out = [];
  for (let bm = lastMonth(state, today); bm.end >= first; bm = shiftBudgetMonth(bm, -1)) {
    const { byCat } = spending(state, bm);
    let total = 0;
    for (const v of byCat.values()) total += v;
    if (total) out.push({ bm, total, title: reviewTitle(bm, today) });
  }
  return out;
}
