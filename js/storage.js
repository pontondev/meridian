// Saving cities and settings in localStorage, and the "setup link" that
// moves them between devices without an account.
import { makeCity } from './cities.js';
import { isValidTimeZone } from './time.js';

const KEY = 'meridian.state.v1';

export const DEFAULT_SETTINGS = {
  hour12: true,
  unit: 'F', // 'F' or 'C'
  workStart: 9, // local hour, 0-23
  workEnd: 17,
  showWork: true,
};

/** Load saved state, or null on first run. */
export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return sanitize(data);
  } catch {
    return null;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ cities: state.cities, settings: state.settings }));
  } catch {
    // Storage full or blocked (e.g. private mode): the app still works this session.
  }
}

/** Keep only well-formed cities and known settings. Returns null if unusable. */
export function sanitize(data) {
  if (!data || !Array.isArray(data.cities)) return null;
  const seen = new Set();
  const cities = [];
  for (const c of data.cities) {
    if (!c || typeof c.name !== 'string' || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    if (typeof c.tz !== 'string' || !isValidTimeZone(c.tz)) continue;
    const city = makeCity({ name: c.name, country: c.country || '', region: c.region || '', lat: c.lat, lon: c.lon, tz: c.tz });
    if (seen.has(city.id)) continue;
    seen.add(city.id);
    cities.push(city);
  }
  if (!cities.length) return null;
  const s = { ...DEFAULT_SETTINGS };
  const given = data.settings || {};
  if (typeof given.hour12 === 'boolean') s.hour12 = given.hour12;
  if (given.unit === 'F' || given.unit === 'C') s.unit = given.unit;
  for (const k of ['workStart', 'workEnd']) {
    if (Number.isInteger(given[k]) && given[k] >= 0 && given[k] <= 23) s[k] = given[k];
  }
  if (typeof given.showWork === 'boolean') s.showWork = given.showWork;
  return { cities, settings: s };
}

// --- Setup link -------------------------------------------------------------
// The hash holds compact JSON, base64url-encoded:
// { c: [[name, country, lat, lon, tz, region], ...], s: [hour12, unit, start, end, showWork] }

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code) {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export function encodeSetup(state) {
  const s = state.settings;
  const compact = {
    c: state.cities.map((c) => [c.name, c.country, c.lat, c.lon, c.tz, c.region || '']),
    s: [s.hour12 ? 1 : 0, s.unit, s.workStart, s.workEnd, s.showWork ? 1 : 0],
  };
  return toBase64Url(JSON.stringify(compact));
}

/** Decode a setup code, a "#setup=..." hash, or a whole pasted link. */
export function decodeSetup(input) {
  if (!input) return null;
  const m = String(input).trim().match(/(?:#|^)setup=([A-Za-z0-9_-]+)/) || String(input).trim().match(/^([A-Za-z0-9_-]{8,})$/);
  if (!m) return null;
  try {
    const compact = JSON.parse(fromBase64Url(m[1]));
    const [hour12, unit, workStart, workEnd, showWork] = compact.s || [];
    return sanitize({
      cities: (compact.c || []).map(([name, country, lat, lon, tz, region]) => ({ name, country, lat, lon, tz, region })),
      settings: { hour12: hour12 === 1, unit, workStart, workEnd, showWork: showWork === 1 },
    });
  } catch {
    return null;
  }
}

export function setupLink(state, baseUrl) {
  return `${baseUrl.split('#')[0]}#setup=${encodeSetup(state)}`;
}
