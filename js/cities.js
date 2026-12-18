// Cities: the built-in fallback list, Open-Meteo city search, and the
// home city guessed from the device time zone.
import { ZONE_COORDS, ZONE_LINKS } from './zones.js';
import { isValidTimeZone } from './time.js';

// [name, ISO country code, lat, lon, IANA zone] — searchable offline.
const FALLBACK = [
  ['Honolulu', 'US', 21.31, -157.86, 'Pacific/Honolulu'],
  ['Anchorage', 'US', 61.22, -149.9, 'America/Anchorage'],
  ['Los Angeles', 'US', 34.05, -118.24, 'America/Los_Angeles'],
  ['San Francisco', 'US', 37.77, -122.42, 'America/Los_Angeles'],
  ['Seattle', 'US', 47.61, -122.33, 'America/Los_Angeles'],
  ['Vancouver', 'CA', 49.28, -123.12, 'America/Vancouver'],
  ['Phoenix', 'US', 33.45, -112.07, 'America/Phoenix'],
  ['Denver', 'US', 39.74, -104.99, 'America/Denver'],
  ['Mexico City', 'MX', 19.43, -99.13, 'America/Mexico_City'],
  ['Chicago', 'US', 41.88, -87.63, 'America/Chicago'],
  ['Dallas', 'US', 32.78, -96.8, 'America/Chicago'],
  ['Houston', 'US', 29.76, -95.37, 'America/Chicago'],
  ['Atlanta', 'US', 33.75, -84.39, 'America/New_York'],
  ['New York', 'US', 40.71, -74.01, 'America/New_York'],
  ['Washington', 'US', 38.91, -77.04, 'America/New_York'],
  ['Boston', 'US', 42.36, -71.06, 'America/New_York'],
  ['Miami', 'US', 25.76, -80.19, 'America/New_York'],
  ['Toronto', 'CA', 43.65, -79.38, 'America/Toronto'],
  ['Bogotá', 'CO', 4.71, -74.07, 'America/Bogota'],
  ['Lima', 'PE', -12.05, -77.04, 'America/Lima'],
  ['Santiago', 'CL', -33.45, -70.67, 'America/Santiago'],
  ['Buenos Aires', 'AR', -34.6, -58.38, 'America/Argentina/Buenos_Aires'],
  ['São Paulo', 'BR', -23.55, -46.63, 'America/Sao_Paulo'],
  ['Rio de Janeiro', 'BR', -22.91, -43.17, 'America/Sao_Paulo'],
  ['Reykjavík', 'IS', 64.15, -21.94, 'Atlantic/Reykjavik'],
  ['London', 'GB', 51.51, -0.13, 'Europe/London'],
  ['Dublin', 'IE', 53.35, -6.26, 'Europe/Dublin'],
  ['Lisbon', 'PT', 38.72, -9.14, 'Europe/Lisbon'],
  ['Madrid', 'ES', 40.42, -3.7, 'Europe/Madrid'],
  ['Paris', 'FR', 48.86, 2.35, 'Europe/Paris'],
  ['Amsterdam', 'NL', 52.37, 4.9, 'Europe/Amsterdam'],
  ['Berlin', 'DE', 52.52, 13.4, 'Europe/Berlin'],
  ['Rome', 'IT', 41.9, 12.5, 'Europe/Rome'],
  ['Stockholm', 'SE', 59.33, 18.07, 'Europe/Stockholm'],
  ['Warsaw', 'PL', 52.23, 21.01, 'Europe/Warsaw'],
  ['Athens', 'GR', 37.98, 23.73, 'Europe/Athens'],
  ['Istanbul', 'TR', 41.01, 28.98, 'Europe/Istanbul'],
  ['Kyiv', 'UA', 50.45, 30.52, 'Europe/Kiev'],
  ['Moscow', 'RU', 55.76, 37.62, 'Europe/Moscow'],
  ['Cairo', 'EG', 30.04, 31.24, 'Africa/Cairo'],
  ['Lagos', 'NG', 6.52, 3.38, 'Africa/Lagos'],
  ['Nairobi', 'KE', -1.29, 36.82, 'Africa/Nairobi'],
  ['Johannesburg', 'ZA', -26.2, 28.05, 'Africa/Johannesburg'],
  ['Dubai', 'AE', 25.2, 55.27, 'Asia/Dubai'],
  ['Riyadh', 'SA', 24.71, 46.68, 'Asia/Riyadh'],
  ['Tehran', 'IR', 35.69, 51.39, 'Asia/Tehran'],
  ['Karachi', 'PK', 24.86, 67.01, 'Asia/Karachi'],
  ['Mumbai', 'IN', 19.08, 72.88, 'Asia/Kolkata'],
  ['Delhi', 'IN', 28.61, 77.21, 'Asia/Kolkata'],
  ['Bengaluru', 'IN', 12.97, 77.59, 'Asia/Kolkata'],
  ['Kolkata', 'IN', 22.57, 88.36, 'Asia/Kolkata'],
  ['Kathmandu', 'NP', 27.72, 85.32, 'Asia/Kathmandu'],
  ['Dhaka', 'BD', 23.81, 90.41, 'Asia/Dhaka'],
  ['Bangkok', 'TH', 13.76, 100.5, 'Asia/Bangkok'],
  ['Jakarta', 'ID', -6.21, 106.85, 'Asia/Jakarta'],
  ['Singapore', 'SG', 1.35, 103.82, 'Asia/Singapore'],
  ['Kuala Lumpur', 'MY', 3.14, 101.69, 'Asia/Kuala_Lumpur'],
  ['Hong Kong', 'HK', 22.32, 114.17, 'Asia/Hong_Kong'],
  ['Manila', 'PH', 14.6, 120.98, 'Asia/Manila'],
  ['Shanghai', 'CN', 31.23, 121.47, 'Asia/Shanghai'],
  ['Beijing', 'CN', 39.9, 116.41, 'Asia/Shanghai'],
  ['Taipei', 'TW', 25.03, 121.57, 'Asia/Taipei'],
  ['Seoul', 'KR', 37.57, 126.98, 'Asia/Seoul'],
  ['Tokyo', 'JP', 35.68, 139.69, 'Asia/Tokyo'],
  ['Guam', 'GU', 13.44, 144.79, 'Pacific/Guam'],
  ['Perth', 'AU', -31.95, 115.86, 'Australia/Perth'],
  ['Darwin', 'AU', -12.46, 130.84, 'Australia/Darwin'],
  ['Adelaide', 'AU', -34.93, 138.6, 'Australia/Adelaide'],
  ['Brisbane', 'AU', -27.47, 153.03, 'Australia/Brisbane'],
  ['Sydney', 'AU', -33.87, 151.21, 'Australia/Sydney'],
  ['Melbourne', 'AU', -37.81, 144.96, 'Australia/Melbourne'],
  ['Auckland', 'NZ', -36.85, 174.76, 'Pacific/Auckland'],
  ['Suva', 'FJ', -18.14, 178.44, 'Pacific/Fiji'],
];

let regionNames;
/** "US" -> "United States" using the browser's built-in names. */
export function countryName(code) {
  if (!code) return '';
  try {
    regionNames ||= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code.toUpperCase()) || code;
  } catch {
    return code;
  }
}

/** Build a city record. `id` keeps duplicates out of the list. */
export function makeCity({ name, country, region = '', lat, lon, tz }) {
  const id = `${name}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
  return { id, name, country, region, lat: +lat.toFixed(4), lon: +lon.toFixed(4), tz };
}

const fallbackCities = () => FALLBACK
  .filter((c) => isValidTimeZone(c[4]))
  .map(([name, cc, lat, lon, tz]) => makeCity({ name, country: countryName(cc), lat, lon, tz }));

let fallbackCache;
export function builtInCities() {
  fallbackCache ||= fallbackCities();
  return fallbackCache;
}

export function findBuiltIn(name) {
  return builtInCities().find((c) => c.name === name);
}

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Search the built-in list: names starting with the query first. */
export function searchOffline(query) {
  const q = fold(query.trim());
  if (!q) return builtInCities().slice();
  const starts = [];
  const contains = [];
  for (const c of builtInCities()) {
    const n = fold(c.name);
    if (n.startsWith(q)) starts.push(c);
    else if (n.includes(q) || fold(c.country).startsWith(q)) contains.push(c);
  }
  return [...starts, ...contains];
}

/** Search Open-Meteo's free geocoding API (no key). Throws when offline. */
export async function searchOnline(query, signal) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=12&language=en&format=json`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const data = await res.json();
  return (data.results || [])
    .filter((r) => r.timezone && isValidTimeZone(r.timezone))
    .map((r) => makeCity({
      name: r.name,
      country: r.country || countryName(r.country_code),
      region: r.admin1 && r.admin1 !== r.name ? r.admin1 : '',
      lat: r.latitude,
      lon: r.longitude,
      tz: r.timezone,
    }));
}

/** Canonical zone name (Asia/Calcutta -> Asia/Kolkata). */
export function canonicalZone(tz) {
  return ZONE_COORDS[tz] ? tz : (ZONE_LINKS[tz] || tz);
}

/**
 * A home city for a device time zone, without network or location access:
 * a built-in city named after the zone if there is one (America/New_York ->
 * New York), otherwise the zone's own coordinates from the tz database.
 */
export function cityForZone(deviceTz) {
  const tz = canonicalZone(deviceTz);
  const place = tz.split('/').pop().replace(/_/g, ' ');
  const builtIn = builtInCities().find((c) => c.name === place && canonicalZone(c.tz) === tz);
  if (builtIn) return { ...builtIn, tz: deviceTz };
  const z = ZONE_COORDS[tz];
  if (z) return makeCity({ name: place, country: countryName(z[2]), lat: z[0], lon: z[1], tz: deviceTz });
  // Unknown zone (e.g. "UTC"): a card with no sky location on the equator.
  return makeCity({ name: place || 'UTC', country: '', lat: 0, lon: 0, tz: isValidTimeZone(deviceTz) ? deviceTz : 'UTC' });
}

/** First-run list: home (device zone), Los Angeles, New York, London, Tokyo. */
export function defaultCities(deviceTz) {
  const home = cityForZone(deviceTz);
  const list = [home];
  for (const name of ['Los Angeles', 'New York', 'London', 'Tokyo']) {
    const c = findBuiltIn(name);
    if (c && !list.some((x) => x.id === c.id)) list.push(c);
  }
  return list;
}
