// The one save, in localStorage["budgetbird.state.v1"]. Every key this app owns starts
// with "budgetbird." because all github.io project sites share one storage origin.
import { defaultState, validateState } from './state.js';

export const PREFIX = 'budgetbird.';
export const KEY = 'budgetbird.state.v1';
export const DAMAGED = 'budgetbird.state.v1.damaged';

/** Copy unreadable text aside without ever overwriting an earlier copy. */
function keepDamaged(storage, raw) {
  for (let n = 1; n < 1000; n++) {
    const key = n === 1 ? DAMAGED : `${DAMAGED}.${n}`;
    const existing = storage.getItem(key);
    if (existing === raw) return key;
    if (existing === null) {
      storage.setItem(key, raw);
      return key;
    }
  }
  return null;
}

/**
 * Read the save. status: 'new' (nothing saved yet), 'ok', or 'damaged' (the text was copied
 * to the damaged key; the caller must not save over it until the person chooses).
 */
export function loadState(storage) {
  const raw = storage.getItem(KEY);
  if (raw === null) return { status: 'new', state: defaultState() };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  const errors = parsed === undefined ? ['Not JSON'] : validateState(parsed);
  if (errors.length) {
    let copiedTo = null;
    try {
      copiedTo = keepDamaged(storage, raw);
    } catch {
      copiedTo = null;
    }
    return { status: 'damaged', state: defaultState(), copiedTo, errors };
  }
  return { status: 'ok', state: parsed };
}

export function saveState(storage, state) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Remove this app's keys only. Never storage.clear(). */
export function resetAll(storage) {
  const mine = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && k.startsWith(PREFIX)) mine.push(k);
  }
  for (const k of mine) storage.removeItem(k);
  return mine;
}
