// Two small nudges worked out from the records (FEATURES-2.md §8, §10).
import { todayISO, diffDays } from './dates.js';
import { billsByDue } from './bills.js';

export const BACKUP_AFTER_DAYS = 14;
export const BADGE_SOON_DAYS = 3;

/** Anything the person entered: an entry (the starting balance counts), a goal, a bill, a
 *  limit or a quick spend. Settings alone (currency, theme) are not worth a backup. */
const hasRecords = (s) => s.entries.length + s.goals.length + s.bills.length + s.budgets.length + s.presets.length > 0;

/**
 * Home's "Back up your data" row: never backed up and anything entered (so it shows as soon as
 * Get started has put something in; Max, 2026-12-15), or 14+ days since the last backup.
 * → null, or { days } (null days = never backed up).
 */
export function backupReminder(state, today) {
  const last = state.ui.lastBackupAt;
  if (last === null || last === undefined) return hasRecords(state) ? { days: null } : null;
  const days = diffDays(todayISO(new Date(last)), today);
  return days >= BACKUP_AFTER_DAYS ? { days } : null;
}

/** The app icon's number: bills overdue or due within 3 days. */
export function badgeCount(state, today) {
  let n = 0;
  for (const { due, overdue } of billsByDue(state, today)) if (overdue || diffDays(today, due) <= BADGE_SOON_DAYS) n++;
  return n;
}

/** budget-bird-backup-2026-12-14.json */
export const backupFileName = (today) => `budget-bird-backup-${today}.json`;
