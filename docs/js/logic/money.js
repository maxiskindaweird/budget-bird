// Money is always whole cents (hundredths of the main unit, whatever the currency) in safe
// integers. Nothing here multiplies or divides by a fraction: percentages and splits use
// integer floor division. How amounts read follows the chosen currency and the phone's own
// number style (HK$1,234.50, 1.234,50 €, ¥1,235), always in Western digits.
import { LEGACY_CURRENCY, isCurrency } from './currency.js';

export const MAX_CENTS = 99_999_999_999; // 999,999,999.99

let code = LEGACY_CURRENCY;
let locale = pickLocale(globalThis.navigator?.language);
let formats = new Map();

function pickLocale(tag) {
  try {
    return new Intl.Locale(Intl.NumberFormat.supportedLocalesOf([tag])[0] ?? 'en-US', { numberingSystem: 'latn' }).toString();
  } catch {
    return 'en-US';
  }
}

/** The currency amounts are shown in (an ISO 4217 code). Unknown codes are ignored. */
export function setCurrency(next) {
  if (!isCurrency(next) || next === code) return;
  code = next;
  formats = new Map();
}
export const currencyCode = () => code;

/** The language and region whose number style amounts follow (the phone's, unless a test sets one). */
export function setLocale(tag) {
  locale = pickLocale(tag);
  formats = new Map();
}

function format(style, digits) {
  const key = `${style}:${digits}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { style, currency: code, currencyDisplay: 'symbol', minimumFractionDigits: digits, maximumFractionDigits: digits });
    formats.set(key, f);
  }
  return f;
}

/** Some browsers write the yen and won signs full width (￥, ￦), which our fonts lack and which
 *  leave a gap; Safari writes the plain ones. */
const tidy = (text) => text.replace(/\uFFE5/g, '¥').replace(/\uFFE6/g, '₩');

function partOf(parts, type) {
  return parts.find((p) => p.type === type)?.value;
}

/** 2, or 0 for a currency without minor units (yen, won). Amounts never show more than 2. */
export function decimals() {
  const key = 'decimals';
  if (!formats.has(key)) formats.set(key, Math.min(2, new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits));
  return formats.get(key);
}

/** The smallest amount that can be shown, in cents: 1, or 100 for a currency without minor units. */
export const step = () => (decimals() === 0 ? 100 : 1);

/** Cents rounded down to what the currency can show. */
export function floorStep(cents) {
  const s = step();
  return divFloor(cents, s) * s;
}

/** How 1,234.50 reads in another currency, in this number style: "HK$1,234.50", "¥1,235". */
export function sampleIn(other) {
  const d = Math.min(2, new Intl.NumberFormat('en', { style: 'currency', currency: other }).resolvedOptions().maximumFractionDigits);
  return tidy(new Intl.NumberFormat(locale, { style: 'currency', currency: other, currencyDisplay: 'symbol', minimumFractionDigits: d, maximumFractionDigits: d }).format(1234.5));
}

/** Another currency's symbol in this number style ("HK$", "€"), or its code where it has none. */
export function symbolIn(other) {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency: other, currencyDisplay: 'symbol' }).formatToParts(1);
  return tidy(partOf(parts, 'currency') ?? other);
}

/** The symbol, and whether it follows the number in this number style ("€" after "4,80"). */
export function currencySymbol() {
  const parts = format('currency', 0).formatToParts(1);
  const at = parts.findIndex((p) => p.type === 'currency');
  return { symbol: tidy(parts[at]?.value ?? code), after: at > parts.findIndex((p) => p.type === 'integer') };
}

function separators() {
  const key = 'seps';
  if (!formats.has(key)) {
    const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, useGrouping: true }).formatToParts(1234.5);
    formats.set(key, { decimal: partOf(parts, 'decimal') ?? '.', group: partOf(parts, 'group') ?? ',' });
  }
  return formats.get(key);
}

export function isCents(n) {
  return Number.isSafeInteger(n);
}

export function isPositiveCents(n) {
  return Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS;
}

/**
 * Parse what a person typed ("48", "48.5", "1,200.00", "HK$9", "4,80 €", "1.200") into cents,
 * or null. Either "." or "," can be the decimal point: the last one is, when both appear; on its
 * own, one followed by exactly three digits is a thousands separator unless it's this number
 * style's decimal point. A currency without minor units takes whole amounts only.
 */
export function parseAmount(input) {
  if (typeof input !== 'string') return null;
  let s = input.trim().toLocaleLowerCase();
  const { symbol } = currencySymbol();
  for (const t of [symbol.toLocaleLowerCase(), code.toLowerCase()].sort((a, b) => b.length - a.length)) {
    if (s.startsWith(t)) s = s.slice(t.length);
    if (s.endsWith(t)) s = s.slice(0, -t.length);
  }
  s = s.replace(/^\p{Sc}+|\p{Sc}+$/gu, '').replace(/[\s'’]/g, '');
  const { decimal } = separators();
  const marks = s.match(/[.,]/g) ?? [];
  let whole = s;
  let frac = '';
  if (marks.length) {
    const at = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    const last = s[at];
    const count = marks.filter((m) => m === last).length;
    let point;
    if (new Set(marks).size === 2) {
      if (count > 1) return null; // "1,2.3.4"
      point = true; // "1,234.50", "1.234,50"
    } else if (count > 1) {
      if (last === decimal) return null; // "12.3.4"
      point = false; // "1,234,567"
    } else point = last === decimal || s.length - at - 1 !== 3 || !/^[1-9]\d{0,2}$/.test(s.slice(0, at));
    if (point) {
      whole = s.slice(0, at);
      frac = s.slice(at + 1);
    }
    whole = whole.replace(/[.,]/g, '');
  }
  if (!/^\d{0,9}$/.test(whole) || !/^\d{0,2}$/.test(frac)) return null;
  if (whole === '' && frac === '') return null;
  if (decimals() === 0 && /[1-9]/.test(frac)) return null;
  const cents = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

/** Floor division for integers, correct for negatives too. */
export function divFloor(a, b) {
  const r = ((a % b) + b) % b;
  return (a - r) / b;
}

/** Ceiling division for non-negative integers. */
export function divCeil(a, b) {
  return divFloor(a + b - 1, b);
}

export function sum(list) {
  let total = 0;
  for (const n of list) {
    if (!Number.isSafeInteger(n)) throw new TypeError(`Not whole cents: ${n}`);
    total += n;
  }
  if (!Number.isSafeInteger(total)) throw new RangeError('Total out of range');
  return total;
}

/** pct is a whole percent (0–100). Rounds down to the cent. */
export function percentOf(cents, pct) {
  return divFloor(cents * pct, 100);
}

/** Hide amounts (FEATURES-2.md §3): while on, every figure shown reads HK$•••• (always the
 *  same width, the symbol where this number style puts it) and nothing else changes. Inputs,
 *  CSV and backups keep the real amounts. */
export const MASK = '••••';
let hidden = false;
export const setAmountsHidden = (on) => (hidden = Boolean(on));
export const amountsHidden = () => hidden;

function masked(style) {
  const key = `mask:${style}`;
  if (!formats.has(key)) {
    let out = '';
    let put = false;
    for (const p of format(style, 0).formatToParts(0)) {
      if (p.type === 'integer' || p.type === 'group' || p.type === 'decimal' || p.type === 'fraction') {
        if (!put) out += MASK;
        put = true;
      } else out += p.value;
    }
    formats.set(key, tidy(out));
  }
  return formats.get(key);
}

/**
 * Display text. sign: 'auto' (minus only when negative), 'in' (+), 'out' (−), 'none'.
 * compact drops ".00" when there are no cents. whole rounds to whole units (Home's figure, when
 * the cents won't fit). symbol: false drops the currency symbol.
 */
export function formatMoney(cents, { sign = 'auto', compact = false, whole: rounded = false, symbol = true } = {}) {
  const style = symbol ? 'currency' : 'decimal';
  if (hidden) return masked(style);
  const abs = Math.abs(cents);
  let body;
  if (decimals() === 0 || rounded) body = format(style, 0).format(String(divFloor(abs + 50, 100)));
  else {
    const frac = abs % 100;
    const whole = (abs - frac) / 100;
    body = compact && frac === 0 ? format(style, 0).format(String(whole)) : format(style, 2).format(`${whole}.${String(frac).padStart(2, '0')}`);
  }
  let pre = '';
  if (sign === 'in') pre = '+';
  else if (sign === 'out') pre = '−';
  else if (sign === 'auto' && cents < 0) pre = '−';
  return pre + tidy(body);
}

/** "720 / 1,000" style pair, both compact, currency once. */
export function formatPair(a, b) {
  return `${formatMoney(a, { compact: true })} / ${formatMoney(b, { compact: true, symbol: false })}`;
}

/** Plain decimal for CSV and inputs: "48.00", "1200.50". */
export function toPlain(cents) {
  const abs = Math.abs(cents);
  const frac = abs % 100;
  return (cents < 0 ? '-' : '') + String((abs - frac) / 100) + '.' + String(frac).padStart(2, '0');
}

/** For an input field: "48" or "48.50" (with this number style's decimal point, no grouping). */
export function toInput(cents) {
  const abs = Math.abs(cents);
  if (decimals() === 0) return String(divFloor(abs + 50, 100));
  const frac = abs % 100;
  const whole = (abs - frac) / 100;
  return frac === 0 ? String(whole) : `${whole}${separators().decimal}${String(frac).padStart(2, '0')}`;
}

/** What an empty amount field shows: "0.00", "0,00" or "0". */
export function inputPlaceholder() {
  return decimals() === 0 ? '0' : `0${separators().decimal}00`;
}
