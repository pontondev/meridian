// Time-zone helpers. All DST and offset rules come from the browser's
// Intl API, never hand-written tables. Functions here are pure so they
// can be tested in Node (tests/run.mjs) and in the browser (tests.html).

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const MINUS = '\u2212'; // proper minus sign, reads better than a hyphen

const partsCache = new Map();

// One cached formatter per time zone: creating Intl formatters is slow.
function partsFormatter(tz) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      weekday: 'short',
    });
    partsCache.set(tz, f);
  }
  return f;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Wall-clock parts of instant `ms` in zone `tz`. */
export function localParts(ms, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(ms)) {
    if (p.type === 'weekday') out.weekday = WEEKDAYS.indexOf(p.value);
    else if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  if (out.hour === 24) out.hour = 0; // very old engines ignore hourCycle
  return out;
}

/** Minutes the zone is ahead of UTC at instant `ms` (e.g. +330 for India). */
export function offsetMinutes(ms, tz) {
  const p = localParts(ms, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const whole = Math.floor(ms / 1000) * 1000;
  return Math.round((asUtc - whole) / MINUTE);
}

/** Calendar-day number of the local date, for comparing days across zones. */
function dayNumber(p) {
  return Math.round(Date.UTC(p.year, p.month - 1, p.day) / DAY);
}

/** Calendar days `tz` is ahead of `homeTz` at instant `ms` (-1, 0, 1, ...). */
export function dayDiff(ms, tz, homeTz) {
  return dayNumber(localParts(ms, tz)) - dayNumber(localParts(ms, homeTz));
}

/** "Yesterday" / "Today" / "Tomorrow" (or "+2 days") relative to home. */
export function relativeDayLabel(diff) {
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return `${diff > 0 ? '+' : MINUS}${Math.abs(diff)} days`;
}

/** Offset vs. home: "+6h", "−10h", "+5:30", "Same time". */
export function formatOffset(minutes) {
  if (minutes === 0) return 'Same time';
  const sign = minutes > 0 ? '+' : MINUS;
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m ? `${sign}${h}:${String(m).padStart(2, '0')}` : `${sign}${h}h`;
}

/** Big clock text: { time: "6:05", suffix: "PM" } or { time: "18:05", suffix: "" }. */
export function clockParts(ms, tz, hour12) {
  const p = localParts(ms, tz);
  const mm = String(p.minute).padStart(2, '0');
  if (!hour12) return { time: `${String(p.hour).padStart(2, '0')}:${mm}`, suffix: '' };
  const h = p.hour % 12 || 12;
  return { time: `${h}:${mm}`, suffix: p.hour < 12 ? 'AM' : 'PM' };
}

/** One-line time, e.g. "6:00 PM" or "18:00". */
export function formatClock(ms, tz, hour12) {
  const c = clockParts(ms, tz, hour12);
  return c.suffix ? `${c.time} ${c.suffix}` : c.time;
}

/** Short hour label for ruler cells: "9a", "12p" or "09", "12". */
export function hourLabel(hour, hour12) {
  if (!hour12) return String(hour).padStart(2, '0');
  const h = hour % 12 || 12;
  return `${h}${hour < 12 ? 'a' : 'p'}`;
}

/** "Wed 18 Dec" for instant `ms` in zone `tz`. */
export function shortDate(ms, tz) {
  const p = localParts(ms, tz);
  return `${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}`;
}

export function weekdayName(ms, tz) {
  return WEEKDAYS[localParts(ms, tz).weekday];
}

/** "+3h 15m", "−45m", "+1d 2h" — distance of a preview from now. */
export function formatDuration(minutes) {
  const sign = minutes < 0 ? MINUS : '+';
  let m = Math.abs(Math.round(minutes));
  const d = Math.floor(m / 1440); m -= d * 1440;
  const h = Math.floor(m / 60); m -= h * 60;
  const bits = [];
  if (d) bits.push(`${d}d`);
  if (h) bits.push(`${h}h`);
  if (m || !bits.length) bits.push(`${m}m`);
  return sign + bits.join(' ');
}

/** Round an instant to the nearest 15-minute mark. Every real-world zone's
 *  offset is a multiple of 15 minutes, so this lands on :00/:15/:30/:45
 *  local time everywhere at once. */
export function snapQuarter(ms) {
  const q = 15 * MINUTE;
  return Math.round(ms / q) * q;
}

/**
 * Local hour boundaries of `tz` between `startMs` and `endMs`.
 * Returns [{ t, hour, minute, weekday }] where t is the absolute instant at
 * which a local hour begins. Works for half-hour zones (India), 45-minute
 * zones (Nepal) and DST days (a skipped or repeated hour simply shows up as
 * a jump or repeat in `hour`).
 */
export function hourBoundaries(tz, startMs, endMs) {
  const step = 15 * MINUTE;
  const out = [];
  let t = Math.ceil(startMs / step) * step;
  while (t <= endMs) {
    const p = localParts(t, tz);
    if (p.minute === 0) {
      out.push({ t, hour: p.hour, weekday: p.weekday });
      // Skip ahead 45 min (not 60) so a 30-minute DST shift is never missed.
      t += 2 * step;
    }
    t += step;
  }
  return out;
}

/** Device time zone, e.g. "Pacific/Honolulu". */
export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** True when the device locale prefers a 12-hour clock. */
export function devicePrefers12h() {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false;
  } catch {
    return true;
  }
}

/** Is a time zone name usable by this browser? */
export function isValidTimeZone(tz) {
  try {
    partsFormatter(tz);
    return true;
  } catch {
    return false;
  }
}
