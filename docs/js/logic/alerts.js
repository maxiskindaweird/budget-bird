// Budget alerts at 80%, 100% and over. Whether an alert is active is worked out from the
// records, so undoing the spending removes it. "Fire once" uses the keys in ui.alertsShown.
import { spentByCategory } from './ledger.js';

export const LEVELS = ['80', '100', 'over'];

/** Highest level reached, or null. Integer comparisons only. */
export function levelFor(spent, limit) {
  if (!(limit > 0)) return null;
  if (spent > limit) return 'over';
  if (spent === limit) return '100';
  if (spent * 100 >= limit * 80) return '80';
  return null;
}

export function reachedLevels(spent, limit) {
  const top = levelFor(spent, limit);
  return top ? LEVELS.slice(0, LEVELS.indexOf(top) + 1) : [];
}

export const alertKey = (bm, categoryId, level) => `${bm.start}|${categoryId}|${level}`;

/** Every alert level currently reached in this budget month. */
export function activeAlerts(state, bm) {
  const spent = spentByCategory(state.entries, bm);
  const out = [];
  for (const b of state.budgets) {
    const s = spent[b.categoryId] || 0;
    for (const level of reachedLevels(s, b.limit)) {
      out.push({ key: alertKey(bm, b.categoryId, level), categoryId: b.categoryId, level, spent: s, limit: b.limit });
    }
  }
  return out;
}

/** Active alerts that haven't been shown yet this budget month. */
export function alertsToFire(state, bm) {
  const shown = new Set(state.ui.alertsShown);
  return activeAlerts(state, bm).filter((a) => !shown.has(a.key));
}

export function markAlertsShown(state, alerts) {
  if (!alerts.length) return state;
  const keys = new Set(state.ui.alertsShown);
  for (const a of alerts) keys.add(a.key);
  return { ...state, ui: { ...state.ui, alertsShown: [...keys] } };
}

/** Per category: the highest active level, for rows and the alert line. */
export function topAlerts(state, bm) {
  const top = new Map();
  for (const a of activeAlerts(state, bm)) top.set(a.categoryId, a);
  return [...top.values()];
}
