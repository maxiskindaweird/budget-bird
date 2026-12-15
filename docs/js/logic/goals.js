// Goals and automatic saving. Goal money is a reservation inside the total balance:
// moving money in or out never changes the total, only what's available to spend.
import { addMonths } from './dates.js';
import { divCeil, percentOf, floorStep } from './money.js';
import { goalSaved, totals } from './ledger.js';

export function goalRemaining(state, goal) {
  return Math.max(0, goal.target - goalSaved(state, goal.id));
}

export const goalReached = (state, goal) => goalSaved(state, goal.id) >= goal.target;

/** Most that can go into a goal now: what's available, and no more than the goal still needs. */
export function maxIntoGoal(state, goalId) {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) return 0;
  return Math.max(0, Math.min(totals(state).available, goalRemaining(state, goal)));
}

export function moveIntoGoal(state, { id, goalId, amount, date, createdAt }) {
  if (!(Number.isSafeInteger(amount) && amount > 0)) return { ok: false, reason: 'Enter an amount.' };
  if (amount > maxIntoGoal(state, goalId)) return { ok: false, reason: 'More than you can put in.' };
  const move = { id, goalId, amount, date, createdAt };
  return { ok: true, state: { ...state, goalMoves: [...state.goalMoves, move] } };
}

export function moveOutOfGoal(state, { id, goalId, amount, date, createdAt }) {
  if (!(Number.isSafeInteger(amount) && amount > 0)) return { ok: false, reason: 'Enter an amount.' };
  if (amount > goalSaved(state, goalId)) return { ok: false, reason: 'More than the goal holds.' };
  const move = { id, goalId, amount: -amount, date, createdAt };
  return { ok: true, state: { ...state, goalMoves: [...state.goalMoves, move] } };
}

/** How many monthly saves fit from today up to the deadline (today counts as the first). */
export function savesBeforeDeadline(today, deadline) {
  if (deadline < today) return 0;
  let k = 0;
  while (k < 1200 && addMonths(today, k) <= deadline) k++;
  return k;
}

/** Suggested amount per month to reach the target by the deadline, rounded up to whole dollars. */
export function monthlySuggestion(state, goal, today) {
  if (!goal.deadline) return null;
  const remaining = goalRemaining(state, goal);
  if (remaining === 0) return { reached: true };
  const months = savesBeforeDeadline(today, goal.deadline);
  if (months === 0) return { late: true, remaining };
  const perMonth = divCeil(divCeil(remaining, months), 100) * 100;
  return { perMonth, months, remaining };
}

/* ---------- Automatic saving ---------- */

export function autoSaveProblem(state, rule) {
  if (!rule.enabled) return null;
  if (!rule.goalId || !state.goals.some((g) => g.id === rule.goalId)) return 'Pick a goal first.';
  if (!(Number.isInteger(rule.percent) && rule.percent >= 1 && rule.percent <= 100)) return 'Pick a percentage from 1 to 100.';
  return null;
}

/**
 * Amount to set aside for an income entry: the percentage, capped by what's available
 * and by what the goal still needs. The entry's own existing auto move is left out of the sums.
 */
export function autoAmount(state, entry, goalId, percent) {
  const without = { ...state, goalMoves: state.goalMoves.filter((m) => m.entryId !== entry.id) };
  const goal = without.goals.find((g) => g.id === goalId);
  if (!goal || entry.type !== 'in') return 0;
  const wanted = floorStep(percentOf(entry.amount, percent));
  return Math.max(0, Math.min(wanted, totals(without).available, goalRemaining(without, goal)));
}

/**
 * Apply the rule to a newly saved income. One move per entry: running it again
 * for the same entry replaces the amount instead of adding a second move.
 */
export function applyAutoSave(state, entry, { moveId, createdAt }) {
  const rule = state.autoSave;
  const existing = state.goalMoves.find((m) => m.entryId === entry.id);
  const goalId = existing ? existing.goalId : rule.goalId;
  const percent = existing ? existing.percent : rule.percent;
  if (!existing && (!rule.enabled || autoSaveProblem(state, rule))) return state;
  const amount = autoAmount(state, entry, goalId, percent);
  const others = state.goalMoves.filter((m) => m.entryId !== entry.id);
  if (amount === 0) return { ...state, goalMoves: others };
  const move = {
    id: existing ? existing.id : moveId,
    goalId,
    amount,
    date: entry.date,
    createdAt: existing ? existing.createdAt : createdAt,
    entryId: entry.id,
    percent,
  };
  return { ...state, goalMoves: [...others, move] };
}
