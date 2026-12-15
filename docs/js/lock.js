// Lock with Face ID (FEATURES-2.md §2). Turning it on makes a passkey on this phone (platform
// authenticator, user verification required) and keeps only its id and public key. The app
// locks on launch and after a minute or more away. Unlocking asks for a signature over a fresh
// random challenge and checks it here (logic/webauthn.js) against the stored key. The lock
// screen covers everything, shows no figures, and keeps the Unlock button in the bottom half.
// The data itself isn't encrypted: this stops someone using an unlocked phone, nothing more.
import { h } from './dom.js';
import { app } from './ctx.js';
import { openSheet } from './sheet.js';
import { shake } from './motion.js';
import { toB64url, fromB64url, randomChallenge, verifyAssertion } from './logic/webauthn.js';
import { planImport } from './logic/backup.js';
import { defaultState } from './logic/state.js';
import { setUi } from './logic/actions.js';
import { resetAll } from './logic/store.js';

export const LOCK_AFTER_MS = 60 * 1000;
const ES256 = -7;
const rpId = () => location.hostname;

export const canLock = () => typeof window.PublicKeyCredential === 'function' && !!navigator.credentials?.create;

/** Make the passkey. → { ok: true, lock: { id, key } } or { ok: false, reason }. Must run from a tap. */
export async function createLock() {
  if (!canLock()) return { ok: false, reason: 'Face ID isn’t available in this browser.' };
  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Budget Bird', id: rpId() },
        user: { id: randomChallenge(16), name: 'Budget Bird', displayName: 'Budget Bird' },
        challenge: randomChallenge(),
        pubKeyCredParams: [{ type: 'public-key', alg: ES256 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        attestation: 'none',
        timeout: 60000,
      },
    });
    const res = cred?.response;
    const key = res?.getPublicKey?.();
    if (!key || res.getPublicKeyAlgorithm?.() !== ES256) return { ok: false, reason: 'Face ID isn’t available in this browser.' };
    return { ok: true, lock: { id: toB64url(cred.rawId), key: toB64url(key) } };
  } catch (e) {
    return { ok: false, reason: e?.name === 'NotAllowedError' ? '' : 'Face ID couldn’t be set up.' };
  }
}

/** Ask for Face ID and check the signature. → true only for a valid one over this challenge. */
export async function checkLock(lock) {
  if (!lock || !canLock()) return false;
  const challenge = randomChallenge();
  try {
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: rpId(),
        allowCredentials: [{ type: 'public-key', id: fromB64url(lock.id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!cred || toB64url(cred.rawId) !== lock.id) return false;
    const r = cred.response;
    return await verifyAssertion({
      publicKey: lock.key,
      challenge,
      origin: location.origin,
      rpId: rpId(),
      clientDataJSON: r.clientDataJSON,
      authenticatorData: r.authenticatorData,
      signature: r.signature,
    });
  } catch {
    return false;
  }
}

/* ---------- The lock screen ---------- */

let cover = null;
const BEHIND = ['.app-header', '#main', '#dock-stack', '.tabs', '#toasts', '.skip'];

export const isLocked = () => cover !== null;

/** Cover everything until a valid unlock. onUnlocked runs once, after the cover has gone. */
export function showLock({ onUnlocked }) {
  if (cover) return;
  for (const sel of BEHIND) document.querySelector(sel)?.setAttribute('inert', '');
  document.documentElement.dataset.locked = '';
  const note = h('p.lock-note', { role: 'status' });
  const unlock = h('button.btn.primary.wide', { type: 'button' }, 'Unlock');
  let busy = false;
  unlock.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    note.textContent = '';
    const ok = await checkLock(app.state.settings.lock);
    busy = false;
    if (ok) return hideLock(onUnlocked);
    note.textContent = 'That didn’t unlock. Try again.';
    shake(unlock);
  });
  cover = h(
    'div.lock-screen',
    { role: 'dialog', aria: { modal: 'true', label: 'Budget Bird is locked' } },
    h('div.lock-top', h('img.lock-bird', { src: './brand/bird-160.png', alt: '', width: 96, height: 100 }), h('p.lock-title', 'Budget Bird is locked')),
    h('div.lock-actions', note, unlock, h('button.text-btn', { type: 'button', onclick: () => cantUnlock(onUnlocked) }, 'Can’t unlock?')),
  );
  document.body.append(cover);
  unlock.focus({ preventScroll: true });
}

function hideLock(onUnlocked) {
  if (!cover) return;
  cover.remove();
  cover = null;
  for (const sel of BEHIND) document.querySelector(sel)?.removeAttribute('inert');
  delete document.documentElement.dataset.locked;
  onUnlocked?.();
}

/** Can't unlock: restore a backup (it replaces all data) or reset. Either way the lock goes. */
function cantUnlock(onUnlocked) {
  openSheet({
    title: 'Can’t unlock?',
    build(body, sheet) {
      const error = h('p.form-error', { role: 'alert' });
      const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
      const restore = h('button.btn.secondary', { type: 'button', onclick: () => file.click() }, 'Restore a backup');
      file.addEventListener('change', async () => {
        const f = file.files?.[0];
        file.value = '';
        if (!f) return;
        const plan = planImport(defaultState(), await f.text());
        if (!plan.ok) {
          error.textContent = plan.reason;
          return shake(restore);
        }
        sheet.close();
        hideLock(null);
        app.replaceState(setUi(plan.state, { setupDone: true }));
        app.go('home');
        onUnlocked?.({ replaced: true });
      });
      const reset = () => {
        sheet.close();
        resetAll(localStorage);
        hideLock(null);
        app.replaceState(defaultState());
        onUnlocked?.({ replaced: true, reset: true });
      };
      body.append(
        h('p.sheet-text', 'Restoring a backup replaces all the data on this device with the backup. Resetting removes everything. Either way, the lock turns off.'),
        error,
        file,
      );
      sheet.setFoot(restore, h('button.btn.secondary.strong', { type: 'button', onclick: reset }, 'Reset all data'));
    },
  });
}
