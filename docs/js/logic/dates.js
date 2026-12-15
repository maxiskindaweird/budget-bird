// Calendar dates are 'YYYY-MM-DD' strings in the device's local calendar.
// Day arithmetic goes through integer day numbers, so there are no time-zone or DST slips.

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function daysInMonth(y, m) {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

const pad = (n) => String(n).padStart(2, '0');
export const toISO = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

export function parseISO(s) {
  if (typeof s !== 'string') return null;
  const m = RE.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return { y, m: mo, d };
}

export const isValidDate = (s) => parseISO(s) !== null;

// Howard Hinnant's days_from_civil / civil_from_days.
export function toDayNumber(s) {
  const { y, m, d } = parseISO(s);
  const yy = y - (m <= 2 ? 1 : 0);
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromDayNumber(z0) {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return toISO(yoe + era * 400 + (m <= 2 ? 1 : 0), m, d);
}

export const addDays = (s, n) => fromDayNumber(toDayNumber(s) + n);
/** Whole days from a to b (b − a). */
export const diffDays = (a, b) => toDayNumber(b) - toDayNumber(a);

/** Year/month shift with month index arithmetic. */
export function shiftMonth(y, m, n) {
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12);
  return [ny, t - ny * 12 + 1];
}

/**
 * n months after an anchor date, clamped to the month's last day.
 * Always measured from the anchor, so 31 Jan → 28/29 Feb → 31 Mar.
 */
export function addMonths(anchor, n) {
  const { y, m, d } = parseISO(anchor);
  const [ny, nm] = shiftMonth(y, m, n);
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function todayISO(now = new Date()) {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 0 = Sunday … 6 = Saturday. 1970-01-01 was a Thursday. */
export const weekday = (s) => (((toDayNumber(s) + 4) % 7) + 7) % 7;

export function formatShort(s, today) {
  const { y, m, d } = parseISO(s);
  const sameYear = !today || parseISO(today).y === y;
  return sameYear ? `${d} ${MONTHS[m - 1]}` : `${d} ${MONTHS[m - 1]} ${y}`;
}

export function dayHeader(s, today) {
  const diff = diffDays(s, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  return formatShort(s, today);
}

/** "Due tomorrow", "Due in 3 days" style distance in days. */
export function relativeDays(s, today) {
  return diffDays(today, s);
}
