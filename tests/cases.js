// Test cases shared by tests/run.mjs (Node) and tests.html (browser).
// Each case is { name, fn }; fn throws on failure.
import {
  offsetMinutes, dayDiff, relativeDayLabel, formatOffset, hourLabel,
  hourBoundaries, formatDuration, snapQuarter, clockParts, HOUR,
} from '../js/time.js';
import { sunElevation, skyColors } from '../js/sun.js';
import { ZONE_COORDS, ZONE_LINKS } from '../js/zones.js';
import { buildCells, workIntervals, overlapSegments, bestWindows, isWorkHour } from '../js/ruler.js';
import { encodeSetup, decodeSetup } from '../js/storage.js';
import { describeWeather } from '../js/icons.js';
import { weatherAt, formatTemp, forecastUrl } from '../js/weather.js';
import { cityForZone, searchOffline, defaultCities } from '../js/cities.js';
import { moonPhase, moonPhaseName } from '../js/sun.js';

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

  // --- Work hours and overlap ---
  { name: 'Work hours, including an overnight range', fn() {
    ok(isWorkHour(9, 9, 17) && isWorkHour(16, 9, 17) && !isWorkHour(17, 9, 17), 'day shift');
    ok(isWorkHour(23, 22, 6) && isWorkHour(2, 22, 6) && !isWorkHour(12, 22, 6), 'night shift');
  } },
  { name: 'Kolkata work intervals start at :30 UTC', fn() {
    const city = { tz: 'Asia/Kolkata', lat: 22.57, lon: 88.36 };
    const t0 = T('2026-12-18T00:00:00Z');
    const iv = workIntervals(buildCells(city, t0, t0 + 24 * HOUR), 9, 17);
    eq(iv.map((x) => [new Date(x.start).toISOString().slice(11, 16), new Date(x.end).toISOString().slice(11, 16)]), [['03:30', '11:30']]);
  } },
  { name: 'Overlap: London and New York share 14:00–17:00 UTC (winter)', fn() {
    const t0 = T('2026-12-18T00:00:00Z');
    const lists = [
      { tz: 'Europe/London', lat: 51.5, lon: 0 },
      { tz: 'America/New_York', lat: 40.7, lon: -74 },
    ].map((c) => workIntervals(buildCells(c, t0, t0 + 24 * HOUR), 9, 17));
    const best = bestWindows(overlapSegments(lists), t0, t0 + 24 * HOUR);
    eq(best.count, 2);
    eq(best.windows.map((w) => [new Date(w.start).toISOString().slice(11, 16), new Date(w.end).toISOString().slice(11, 16)]), [['14:00', '17:00']]);
  } },
  { name: 'Overlap: touching intervals do not count as overlapping', fn() {
    const segs = overlapSegments([[{ start: 0, end: 10 }], [{ start: 10, end: 20 }]]);
    eq(segs, [{ start: 0, end: 20, count: 1 }]);
  } },
  { name: 'Overlap: no full overlap for Honolulu, London and Tokyo', fn() {
    const t0 = T('2026-12-18T00:00:00Z');
    const lists = [
      { tz: 'Pacific/Honolulu', lat: 21.3, lon: -157.9 },
      { tz: 'Europe/London', lat: 51.5, lon: 0 },
      { tz: 'Asia/Tokyo', lat: 35.7, lon: 139.7 },
    ].map((c) => workIntervals(buildCells(c, t0, t0 + 48 * HOUR), 9, 17));
    eq(bestWindows(overlapSegments(lists), t0, t0 + 48 * HOUR).count, 2);
  } },

  // --- Setup link ---
  { name: 'Setup link round-trips cities (incl. accents) and settings', fn() {
    const state = {
      cities: [
        { name: 'São Paulo', country: 'Brazil', region: '', lat: -23.55, lon: -46.63, tz: 'America/Sao_Paulo' },
        { name: 'Kraków', country: 'Poland', region: 'Lesser Poland', lat: 50.06, lon: 19.94, tz: 'Europe/Warsaw' },
      ],
      settings: { hour12: false, unit: 'C', workStart: 8, workEnd: 16, showWork: false },
    };
    const back = decodeSetup(`https://x.test/meridian/#setup=${encodeSetup(state)}`);
    eq(back.cities.map((c) => [c.name, c.tz, c.region]), [['São Paulo', 'America/Sao_Paulo', ''], ['Kraków', 'Europe/Warsaw', 'Lesser Poland']]);
    eq(back.settings, state.settings);
  } },
  { name: 'Setup link rejects junk and bad time zones', fn() {
    eq(decodeSetup('hello'), null);
    eq(decodeSetup('#setup=!!!'), null);
    const bad = encodeSetup({ cities: [{ name: 'X', country: '', lat: 0, lon: 0, tz: 'Mars/Olympus' }], settings: {} });
    eq(decodeSetup(`#setup=${bad}`), null);
  } },

  // --- Weather ---
  { name: 'WMO weather codes map to icons', fn() {
    eq(describeWeather(0, true).kind, 'clearDay');
    eq(describeWeather(0, false).kind, 'clearNight');
    eq(describeWeather(3).kind, 'cloudy');
    eq(describeWeather(63).kind, 'rain');
    eq(describeWeather(81).kind, 'rain');
    eq(describeWeather(75).kind, 'snow');
    eq(describeWeather(96).kind, 'thunder');
    eq(describeWeather(45).kind, 'fog');
  } },
  { name: 'Weather at a previewed hour uses the hourly forecast', fn() {
    const h = T('2026-12-18T10:00:00Z') / 1000;
    const w = { current: { temp: 20, code: 0 }, hourly: { time: [h, h + 3600], temp: [21, 22], code: [1, 61] } };
    eq(weatherAt(w, T('2026-12-18T11:30:00Z'), false), { temp: 22, code: 61 });
    eq(weatherAt(w, T('2026-12-18T11:30:00Z'), true), { temp: 20, code: 0 });
    eq(weatherAt(w, T('2026-12-19T11:30:00Z'), false), null);
    eq(formatTemp(20, 'F'), '68°');
    eq(formatTemp(20, 'C'), '20°');
  } },
  { name: 'Weather URL batches every city in one request', fn() {
    const url = new URL(forecastUrl([{ lat: 21.31, lon: -157.86 }, { lat: 51.51, lon: -0.13 }]));
    eq(url.searchParams.get('latitude'), '21.31,51.51');
    eq(url.searchParams.get('longitude'), '-157.86,-0.13');
  } },

  // --- Cities ---
  { name: 'Home city from the device time zone', fn() {
    eq(cityForZone('Pacific/Honolulu').name, 'Honolulu');
    eq(cityForZone('America/New_York').name, 'New York');
    eq(cityForZone('Asia/Calcutta').name, 'Kolkata'); // old name some browsers report
    const indy = cityForZone('America/Indiana/Indianapolis');
    ok(indy.name === 'Indianapolis' && Math.abs(indy.lat - 39.77) < 0.1, 'Indianapolis from zone table');
  } },
  { name: 'Default cities skip a duplicate home', fn() {
    eq(defaultCities('Pacific/Honolulu').map((c) => c.name), ['Honolulu', 'Los Angeles', 'New York', 'London', 'Tokyo']);
    eq(defaultCities('Europe/London').map((c) => c.name), ['London', 'Los Angeles', 'New York', 'Tokyo']);
  } },
  { name: 'Offline search ignores accents', fn() {
    eq(searchOffline('sao')[0].name, 'São Paulo');
    eq(searchOffline('reykjavik')[0].name, 'Reykjavík');
  } },
  { name: 'Moon phase matches the 2026 eclipses (solar = new moon, lunar = full moon)', fn() {
    eq(moonPhaseName(moonPhase(T('2026-02-17T12:00:00Z'))), 'New moon'); // annular solar eclipse
    eq(moonPhaseName(moonPhase(T('2026-03-03T11:30:00Z'))), 'Full moon'); // total lunar eclipse
  } },

  // --- Zone table ---
  { name: 'Zone table covers common zones and old aliases', fn() {
    ok(ZONE_COORDS['Pacific/Honolulu'], 'Honolulu');
    ok(ZONE_COORDS['Asia/Kolkata'], 'Kolkata');
    eq(ZONE_LINKS['Asia/Calcutta'], 'Asia/Kolkata');
  } },
];
