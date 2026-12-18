// Weather from Open-Meteo (free, no key; CC BY 4.0, attribution in Settings).
// One batched request covers every city. Results are cached for 30 minutes
// in localStorage so the app shows the last known weather offline.

const KEY = 'meridian.weather.v1';
const TTL = 30 * 60_000;

const coordKey = (c) => `${c.lat.toFixed(2)},${c.lon.toFixed(2)}`;

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || { fetchedAt: 0, places: {} };
  } catch {
    return { fetchedAt: 0, places: {} };
  }
}

function writeCache(cache) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch { /* ignore */ }
}

/** Cached weather for each city (may be stale or missing). */
export function cachedWeather(cities) {
  const cache = readCache();
  const out = new Map();
  for (const c of cities) {
    const w = cache.places[coordKey(c)];
    if (w) out.set(c.id, w);
  }
  return out;
}

/** True when the cache is older than 30 minutes or lacks a city. */
export function weatherIsStale(cities, now = Date.now()) {
  const cache = readCache();
  if (now - cache.fetchedAt > TTL) return true;
  return cities.some((c) => !cache.places[coordKey(c)]);
}

/** Build the single batched forecast URL. */
export function forecastUrl(cities) {
  const params = new URLSearchParams({
    latitude: cities.map((c) => c.lat.toFixed(2)).join(','),
    longitude: cities.map((c) => c.lon.toFixed(2)).join(','),
    current: 'temperature_2m,weather_code,is_day',
    hourly: 'temperature_2m,weather_code',
    past_hours: '25', // the ruler previews up to 24h back
    forecast_hours: '50', // ...and 48h ahead
    timeformat: 'unixtime',
    timezone: 'GMT',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

/** Fetch fresh weather for all cities; returns the same shape as cachedWeather. */
export async function fetchWeather(cities, signal) {
  if (!cities.length) return new Map();
  const res = await fetch(forecastUrl(cities), { signal });
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  let data = await res.json();
  if (!Array.isArray(data)) data = [data]; // one city returns an object, several an array

  const cache = readCache();
  const places = {};
  cities.forEach((c, i) => {
    const d = data[i];
    if (!d || !d.current || !d.hourly) return;
    places[coordKey(c)] = {
      current: { temp: d.current.temperature_2m, code: d.current.weather_code, isDay: d.current.is_day === 1, time: d.current.time },
      hourly: { time: d.hourly.time, temp: d.hourly.temperature_2m, code: d.hourly.weather_code },
    };
  });
  // Keep entries for other places too, so switching lists back is instant.
  writeCache({ fetchedAt: Date.now(), places: { ...cache.places, ...places } });
  return cachedWeather(cities);
}

/**
 * Weather to show for an instant: the live reading when not previewing,
 * otherwise the forecast for that hour. Returns { temp (°C), code } or null.
 */
export function weatherAt(w, ms, live) {
  if (!w) return null;
  if (live && w.current) return { temp: w.current.temp, code: w.current.code };
  const hour = Math.floor(ms / 3_600_000) * 3600;
  const i = w.hourly.time.indexOf(hour);
  if (i < 0 || w.hourly.temp[i] == null) return null;
  return { temp: w.hourly.temp[i], code: w.hourly.code[i] };
}

export function formatTemp(celsius, unit) {
  const v = unit === 'F' ? celsius * 9 / 5 + 32 : celsius;
  return `${Math.round(v)}°`;
}
