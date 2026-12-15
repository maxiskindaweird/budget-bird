// Updates reach the phone (PRE-DEPLOY.md §6). Every deploy stamps a new cache name into sw.js
// (npm run stamp), so the browser finds a new worker. It waits, and this page keeps running on
// the old one, until Reload on the toast "New version ready": then the new worker takes over
// and the page reloads on it. The save is in localStorage, so the data is the same after.
// Never while a sheet, the review, the lock or Get started is up: the toast steps aside until
// they're gone, and Reload checks again before it reloads.
import { showToast } from './toast.js';

const LOOK_AGAIN_MS = 1000; // while something is up, how often to see if it's gone

let reg = null;
let busy = () => false;
let toast = null; // the toast, while it shows
let offered = false; // a new version is waiting for this page
let dismissed = false; // swiped away: shown again on the next return to the app
let timer = 0;
let asked = false; // this page asked the new worker to take over
let controlled = false;

export function watchUpdates(registration, isBusy) {
  reg = registration;
  busy = isBusy;
  controlled = Boolean(navigator.serviceWorker.controller);
  const found = () => reg.waiting && navigator.serviceWorker.controller && offer();
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => w.state === 'installed' && found());
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first visit's worker taking over is not an update.
    if (!controlled) return void (controlled = true);
    if (asked) return location.reload();
    // Another tab took the new version: this one still runs the old code.
    offer();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    dismissed = false;
    reg.update().catch(() => {});
    if (offered) settle();
  });
  found();
}

function offer() {
  offered = true;
  settle();
}

/** Show the toast when nothing is up; step it aside while something is. */
function settle() {
  clearTimeout(timer);
  if (!offered || dismissed) return;
  if (busy()) {
    toast?.hide();
    toast = null;
    timer = setTimeout(settle, LOOK_AGAIN_MS);
    return;
  }
  if (!toast) {
    const t = showToast('New version ready', {
      kind: 'update',
      stay: true,
      action: { label: 'Reload', run: reload, keep: true },
      onHidden: (byUser) => {
        if (toast === t) toast = null;
        if (byUser) dismissed = true;
      },
    });
    toast = t;
  }
  timer = setTimeout(settle, LOOK_AGAIN_MS);
}

function reload() {
  if (busy()) return settle();
  clearTimeout(timer);
  const waiting = reg?.waiting;
  // No worker waiting: another tab already switched, so a plain reload gets the new version.
  if (!waiting) return location.reload();
  asked = true;
  waiting.postMessage('take-over');
}
