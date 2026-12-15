// The app icon badge (FEATURES-2.md §10), off by default: the number of bills overdue or due
// within 3 days, set on launch, on return and after any change; cleared at 0. iPhone needs
// notification permission for it, asked from the tap that turns it on. It can be a day out of
// date, because only the open app can update it.
import { badgeCount } from './logic/reminders.js';

export const canBadge = () => 'setAppBadge' in navigator;

export function updateBadge(state, today) {
  if (!canBadge()) return;
  const n = state.settings.badge ? badgeCount(state, today) : 0;
  const done = n ? navigator.setAppBadge(n) : navigator.clearAppBadge();
  done?.catch?.(() => {});
}

/** Ask for permission (from the tap). → true if the badge may be shown. */
export async function allowBadge() {
  if (typeof Notification === 'undefined' || !canBadge()) return false;
  try {
    const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    return answer === 'granted';
  } catch {
    return false;
  }
}
