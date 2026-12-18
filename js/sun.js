// Solar position and sky colors.
// Sun math: NOAA solar calculator equations (Meeus-based, J2000 epoch),
// accurate to well under a degree, which is plenty for sky colors.

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/**
 * Sun position at instant `ms` for a place at (lat, lon) in degrees.
 * Returns { elevation, hourAngle } in degrees.
 * elevation: 90 = overhead, 0 = horizon, negative = below the horizon.
 * hourAngle: 0 at local solar noon, negative in the morning, positive after.
 */
export function sunPosition(ms, lat, lon) {
  const jd = ms / 86_400_000 + 2440587.5; // Julian day
  const t = (jd - 2451545) / 36525; // Julian centuries since J2000.0

  const L0 = (((280.46646 + t * (36000.76983 + t * 0.0003032)) % 360) + 360) % 360; // mean longitude
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t); // mean anomaly
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t); // orbit eccentricity
  const Mr = rad(M);
  const C = Math.sin(Mr) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * Mr) * (0.019993 - 0.000101 * t)
    + Math.sin(3 * Mr) * 0.000289; // equation of center
  const omega = 125.04 - 1934.136 * t;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega)); // apparent longitude
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega)); // obliquity
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda)));

  const y = Math.tan(rad(eps) / 2) ** 2;
  const L0r = rad(L0);
  const eqTime = 4 * deg(
    y * Math.sin(2 * L0r)
    - 2 * e * Math.sin(Mr)
    + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
    - 0.5 * y * y * Math.sin(4 * L0r)
    - 1.25 * e * e * Math.sin(2 * Mr),
  ); // minutes

  const utcMinutes = (((ms % 86_400_000) + 86_400_000) % 86_400_000) / 60_000;
  const solarMinutes = (((utcMinutes + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  const hourAngle = solarMinutes / 4 - 180;

  const latR = rad(lat);
  const cosZenith = Math.sin(latR) * Math.sin(decl)
    + Math.cos(latR) * Math.cos(decl) * Math.cos(rad(hourAngle));
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  return { elevation: 90 - deg(zenith), hourAngle };
}

export function sunElevation(ms, lat, lon) {
  return sunPosition(ms, lat, lon).elevation;
}

// Sky gradient stops by sun elevation: [elevation°, top color, bottom color].
// Night below -18°, then astronomical, nautical and civil twilight,
// golden hour (0..6°) and full day above 20°.
const SKY_STOPS = [
  [-18, '#060a18', '#0f1630'], // night
  [-12, '#0a1330', '#1b2650'], // astronomical twilight
  [-6, '#15215a', '#3f3f80'], // nautical twilight
  [-3, '#24357a', '#a65b86'], // civil twilight, pink horizon
  [0, '#33549a', '#ea8460'], // sunrise / sunset
  [6, '#4b82cc', '#f2b773'], // golden hour
  [12, '#3f86d6', '#a9cbe8'],
  [20, '#2c78d2', '#8cc0ef'], // day
];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const STOPS_RGB = SKY_STOPS.map(([e, a, b]) => [e, hexToRgb(a), hexToRgb(b)]);

function mix(a, b, k) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * k));
}
const css = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** Sky colors for a sun elevation: { top, bottom } as rgb() strings,
 *  smoothly interpolated between the stops above. */
export function skyColors(elevation) {
  const s = STOPS_RGB;
  if (elevation <= s[0][0]) return { top: css(s[0][1]), bottom: css(s[0][2]) };
  const last = s[s.length - 1];
  if (elevation >= last[0]) return { top: css(last[1]), bottom: css(last[2]) };
  let i = 0;
  while (elevation > s[i + 1][0]) i++;
  const k = (elevation - s[i][0]) / (s[i + 1][0] - s[i][0]);
  return { top: css(mix(s[i][1], s[i + 1][1], k)), bottom: css(mix(s[i][2], s[i + 1][2], k)) };
}

/** Single color for a ruler cell: the middle of that elevation's sky. */
export function cellColor(elevation) {
  const s = STOPS_RGB;
  const e = Math.max(s[0][0], Math.min(s[s.length - 1][0], elevation));
  let i = 0;
  while (i < s.length - 2 && e > s[i + 1][0]) i++;
  const k = (e - s[i][0]) / (s[i + 1][0] - s[i][0]);
  const top = mix(s[i][1], s[i + 1][1], k);
  const bottom = mix(s[i][2], s[i + 1][2], k);
  return css(mix(top, bottom, 0.3)); // nearer the darker top color, so white labels stay readable
}

/**
 * Moon phase at instant `ms`, 0..1: 0 = new, 0.25 = first quarter,
 * 0.5 = full, 0.75 = last quarter. Mean synodic month from a known new
 * moon (6 Jan 2000 18:14 UTC); good to within about half a day.
 */
export function moonPhase(ms) {
  const days = ms / 86_400_000 + 2440587.5 - 2451550.26;
  const p = (days / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
}

/** SVG path of the lit part of a moon disc (center 12,12, radius r).
 *  Drawn as seen from the northern hemisphere (waxing = lit on the right). */
export function moonLitPath(phase, r = 10) {
  const cx = 12;
  const top = 12 - r;
  const bottom = 12 + r;
  const rx = Math.abs(Math.cos(2 * Math.PI * phase)) * r;
  const waxing = phase < 0.5;
  const gibbous = phase > 0.25 && phase < 0.75;
  // Outer limb: right half when waxing, left half when waning.
  const limbSweep = waxing ? 1 : 0;
  // Terminator: bulges toward the limb for a crescent, away for a gibbous.
  const termSweep = waxing ? (gibbous ? 1 : 0) : (gibbous ? 0 : 1);
  const f = (n) => n.toFixed(2);
  return `M${cx} ${top}A${r} ${r} 0 0 ${limbSweep} ${cx} ${bottom}A${f(rx)} ${r} 0 0 ${termSweep} ${cx} ${top}Z`;
}

const PHASE_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
export function moonPhaseName(phase) {
  return PHASE_NAMES[Math.round(phase * 8) % 8];
}

/** Coarse phase name, used for accessible labels. */
export function skyPhase(elevation) {
  if (elevation < -18) return 'night';
  if (elevation < -12) return 'astronomical twilight';
  if (elevation < -6) return 'nautical twilight';
  if (elevation < 0) return 'civil twilight';
  if (elevation < 6) return 'golden hour';
  return 'day';
}
