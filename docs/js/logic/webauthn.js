// Lock with Face ID (FEATURES-2.md §2): a passkey made on this phone (platform authenticator,
// user verification required). Unlocking asks for a signature over a fresh random challenge,
// and the app checks it here against the stored public key with WebCrypto (ES256, P-256):
// the right ceremony, challenge, origin and site, the user-present and user-verified flags,
// then the signature over authenticatorData ‖ SHA-256(clientDataJSON). Anything else fails.
// The save itself isn't encrypted: this stops someone using an unlocked phone, nothing more.

const enc = new TextEncoder();

export function toB64url(bytes) {
  const b = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text) {
  const s = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const isB64url = (v) => typeof v === 'string' && v.length > 0 && v.length <= 1024 && /^[A-Za-z0-9_-]+$/.test(v);

export function randomChallenge(n = 32) {
  return crypto.getRandomValues(new Uint8Array(n));
}

const bytes = (v) => (v instanceof Uint8Array ? v : new Uint8Array(v));

/** An ECDSA signature as authenticators give it (DER SEQUENCE of two INTEGERs) → r ‖ s, 64 bytes. */
export function derToRaw(der) {
  const d = bytes(der);
  if (d[0] !== 0x30) return null;
  let i = 2;
  if (d[1] & 0x80) i = 2 + (d[1] & 0x7f);
  const part = () => {
    if (d[i] !== 0x02) return null;
    const len = d[i + 1];
    let v = d.slice(i + 2, i + 2 + len);
    i += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) return null;
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = part();
  const s = part();
  if (!r || !s) return null;
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

/** r ‖ s → DER (what a real authenticator returns; used by the test mock). */
export function rawToDer(raw) {
  const r = bytes(raw);
  const int = (v) => {
    let i = 0;
    while (i < v.length - 1 && v[i] === 0) i++;
    let x = v.slice(i);
    if (x[0] & 0x80) x = Uint8Array.of(0, ...x);
    return [0x02, x.length, ...x];
  };
  const body = [...int(r.slice(0, 32)), ...int(r.slice(32, 64))];
  return Uint8Array.of(0x30, body.length, ...body);
}

const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Check an assertion from navigator.credentials.get. All inputs are bytes (ArrayBuffer or
 * Uint8Array) except publicKey (SPKI, base64url), origin and rpId. → true only if every check passes.
 */
export async function verifyAssertion({ publicKey, challenge, origin, rpId, clientDataJSON, authenticatorData, signature }) {
  try {
    const client = JSON.parse(new TextDecoder().decode(bytes(clientDataJSON)));
    if (client.type !== 'webauthn.get') return false;
    if (client.challenge !== toB64url(bytes(challenge))) return false;
    if (client.origin !== origin) return false;
    const auth = bytes(authenticatorData);
    if (auth.length < 37) return false;
    if (!same(auth.slice(0, 32), await sha256(enc.encode(rpId)))) return false;
    const flags = auth[32];
    if (!(flags & 0x01) || !(flags & 0x04)) return false; // user present, user verified
    const raw = derToRaw(signature);
    if (!raw) return false;
    const key = await crypto.subtle.importKey('spki', fromB64url(publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const signed = new Uint8Array(auth.length + 32);
    signed.set(auth, 0);
    signed.set(await sha256(bytes(clientDataJSON)), auth.length);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, signed);
  } catch {
    return false;
  }
}
