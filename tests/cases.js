// Test cases shared by tests/run.mjs (Node) and tests.html (browser).
// Each case is { name, fn }; fn throws on failure.
import {
  offsetMinutes, dayDiff, relativeDayLabel, formatOffset, hourLabel,
  hourBoundaries, formatDuration, snapQuarter, clockParts, HOUR,
} from '../js/time.js';
import { sunElevation, skyColors } from '../js/sun.js';
import { ZONE_COORDS, ZONE_LINKS } from '../js/zones.js';

function eq(actual, expected, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg} expected ${e}, got ${a}`);
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Highest sun elevation over one UTC day (local solar noon). */
function maxElevation(dayStartUtc, lat, lon) {
  let best = -90;
  for (let m = 0; m < 1440; m += 2) best = Math.max(best, sunElevation(dayStartUtc + m * 60_000, lat, lon));
  return best;
}

const T = (iso) => Date.parse(iso);
const HNL = [21.31, -157.86];
const LON = [51.51, -0.13];

export const cases = [
  // --- Sun ---
  { name: 'Honolulu at solar noon in June is near overhead (>80°)', fn() {
    const e = maxElevation(T('2026-06-21T12:00:00Z'), ...HNL);
    ok(e > 80, `got ${e.toFixed(2)}°`);
  } },
  { name: 'Honolulu at solar noon in December is above 45°', fn() {
    // Lowest noon sun of the year: 90 − 21.3 − 23.4 ≈ 45.3°.
    const e = maxElevation(T('2026-12-21T12:00:00Z'), ...HNL);
    ok(e > 45 && e < 46, `got ${e.toFixed(2)}°`);
  } },
  { name: 'London at local midnight in December is below −18°', fn() {
    const e = sunElevation(T('2026-12-18T00:00:00Z'), ...LON);
    ok(e < -18, `got ${e.toFixed(2)}°`);
  } },
  { name: 'Equator at the March equinox: sun ~90° at solar noon', fn() {
    const e = maxElevation(T('2026-03-20T00:00:00Z'), 0, 0);
    ok(e > 89, `got ${e.toFixed(2)}°`);
  } },
  { name: 'Sky colors: night and day differ, endpoints clamp', fn() {
    ok(skyColors(-40).top === skyColors(-18).top, 'night clamp');
    ok(skyColors(60).top === skyColors(20).top, 'day clamp');
    ok(skyColors(-18).top !== skyColors(20).top, 'night vs day');
  } },

  // --- Offsets ---
  { name: 'Asia/Kolkata is +5:30 all year', fn() {
    eq(offsetMinutes(T('2026-01-15T00:00:00Z'), 'Asia/Kolkata'), 330);
    eq(offsetMinutes(T('2026-07-15T00:00:00Z'), 'Asia/Kolkata'), 330);
  } },
  { name: 'Australia/Adelaide is +9:30 in July, +10:30 in January (DST)', fn() {
    eq(offsetMinutes(T('2026-07-15T00:00:00Z'), 'Australia/Adelaide'), 570);
    eq(offsetMinutes(T('2026-01-15T00:00:00Z'), 'Australia/Adelaide'), 630);
  } },
  { name: 'Asia/Kathmandu is +5:45', fn() {
    eq(offsetMinutes(T('2026-12-18T00:00:00Z'), 'Asia/Kathmandu'), 345);
  } },
  { name: 'New York springs forward at 2am on the second Sunday of March', fn() {
    // 2026-03-08 is the second Sunday. 06:59Z = 1:59 EST; 07:00Z = 3:00 EDT.
    eq(offsetMinutes(T('2026-03-08T06:59:00Z'), 'America/New_York'), -300);
    eq(offsetMinutes(T('2026-03-08T07:00:00Z'), 'America/New_York'), -240);
  } },
  { name: 'Offset labels', fn() {
    eq(formatOffset(360), '+6h');
    eq(formatOffset(-600), '\u221210h');
    eq(formatOffset(330), '+5:30');
    eq(formatOffset(-570), '\u22129:30');
    eq(formatOffset(0), 'Same time');
  } },

  // --- Relative day ---
  { name: 'Relative day from Honolulu at 6 PM on Dec 18', fn() {
    const t = T('2026-12-19T04:00:00Z'); // 18:00 HST
    eq(relativeDayLabel(dayDiff(t, 'America/New_York', 'Pacific/Honolulu')), 'Today'); // 23:00
    eq(relativeDayLabel(dayDiff(t, 'Europe/London', 'Pacific/Honolulu')), 'Tomorrow'); // 04:00
    eq(relativeDayLabel(dayDiff(t, 'Asia/Tokyo', 'Pacific/Honolulu')), 'Tomorrow'); // 13:00
    eq(relativeDayLabel(dayDiff(t, 'Pacific/Honolulu', 'Pacific/Honolulu')), 'Today');
  } },
  { name: 'Relative day from Tokyo: Honolulu is yesterday', fn() {
    const t = T('2026-12-19T01:00:00Z'); // 10:00 JST Dec 19 = 15:00 HST Dec 18
    eq(relativeDayLabel(dayDiff(t, 'Pacific/Honolulu', 'Asia/Tokyo')), 'Yesterday');
  } },
  { name: 'Relative day can reach two days (Kiritimati vs Pago Pago)', fn() {
    const t = T('2026-12-19T10:30:00Z'); // 23:30 Dec 18 in Pago Pago (−11), 00:30 Dec 20 in Kiritimati (+14)
    eq(relativeDayLabel(dayDiff(t, 'Pacific/Kiritimati', 'Pacific/Pago_Pago')), '+2 days');
  } },

  // --- Labels and durations ---
  { name: 'Hour labels in 12h and 24h', fn() {
    eq([0, 9, 12, 15].map((h) => hourLabel(h, true)), ['12a', '9a', '12p', '3p']);
    eq([0, 9, 12, 15].map((h) => hourLabel(h, false)), ['00', '09', '12', '15']);
  } },
  { name: 'Clock parts', fn() {
    const t = T('2026-12-19T04:05:00Z');
    eq(clockParts(t, 'Pacific/Honolulu', true), { time: '6:05', suffix: 'PM' });
    eq(clockParts(t, 'Pacific/Honolulu', false), { time: '18:05', suffix: '' });
  } },
  { name: 'Durations for the Back-to-now pill', fn() {
    eq(formatDuration(195), '+3h 15m');
    eq(formatDuration(-45), '\u221245m');
    eq(formatDuration(1560), '+1d 2h');
    eq(formatDuration(0), '+0m');
  } },
  { name: 'Snap to quarter hour', fn() {
    eq(snapQuarter(T('2026-12-18T10:07:00Z')), T('2026-12-18T10:00:00Z'));
    eq(snapQuarter(T('2026-12-18T10:08:00Z')), T('2026-12-18T10:15:00Z'));
  } },

  // --- Ruler hour boundaries ---
  { name: 'Kolkata hour cells start at :30 UTC', fn() {
    const b = hourBoundaries('Asia/Kolkata', T('2026-12-18T00:00:00Z'), T('2026-12-18T03:00:00Z'));
    eq(b.map((x) => new Date(x.t).toISOString().slice(11, 16)), ['00:30', '01:30', '02:30']);
    eq(b.map((x) => x.hour), [6, 7, 8]);
  } },
  { name: 'Kathmandu hour cells start at :15 UTC', fn() {
    const b = hourBoundaries('Asia/Kathmandu', T('2026-12-18T00:00:00Z'), T('2026-12-18T01:59:00Z'));
    eq(b.map((x) => new Date(x.t).toISOString().slice(11, 16)), ['00:15', '01:15']);
  } },
  { name: 'New York ruler skips 2 AM on DST start', fn() {
    const b = hourBoundaries('America/New_York', T('2026-03-08T05:00:00Z'), T('2026-03-08T09:00:00Z'));
    eq(b.map((x) => x.hour), [0, 1, 3, 4, 5]);
    // Every cell is still one real hour long.
    for (let i = 1; i < b.length; i++) eq(b[i].t - b[i - 1].t, HOUR);
  } },
  { name: 'New York ruler repeats 1 AM on DST end', fn() {
    const b = hourBoundaries('America/New_York', T('2026-11-01T04:00:00Z'), T('2026-11-01T08:00:00Z'));
    eq(b.map((x) => x.hour), [0, 1, 1, 2, 3]);
  } },
  { name: 'Lord Howe 30-minute DST shift keeps whole local hours', fn() {
    // DST starts 2026-10-04 at 02:00 local (+10:30 → +11:00).
    const b = hourBoundaries('Australia/Lord_Howe', T('2026-10-03T13:00:00Z'), T('2026-10-03T18:00:00Z'));
    ok(b.every((x, i) => i === 0 || x.t > b[i - 1].t), 'increasing');
    ok(b.some((x, i) => i > 0 && x.t - b[i - 1].t === 1.5 * HOUR), 'one 90-minute cell');
  } },

  // --- Zone table ---
  { name: 'Zone table covers common zones and old aliases', fn() {
    ok(ZONE_COORDS['Pacific/Honolulu'], 'Honolulu');
    ok(ZONE_COORDS['Asia/Kolkata'], 'Kolkata');
    eq(ZONE_LINKS['Asia/Calcutta'], 'Asia/Kolkata');
  } },
];
