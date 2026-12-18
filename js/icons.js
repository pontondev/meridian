// Inline SVG icons, drawn for Meridian. All use currentColor.

const svg = (body, label) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${body}</svg>`;

// --- Weather pieces ---
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>';
const MOON = '<path d="M19.5 14.6A7.6 7.6 0 1 1 9.4 4.5a6 6 0 0 0 10.1 10.1z"/>';
const CLOUD = '<path d="M7 19h10.2a4.3 4.3 0 0 0 .5-8.57A6 6 0 0 0 6.2 9.6 4.7 4.7 0 0 0 7 19z"/>';
// A raised cloud leaves room for rain, snow or lightning underneath.
const CLOUD_HIGH = '<path d="M7 15h10.2a4 4 0 0 0 .5-7.97A5.6 5.6 0 0 0 6.4 6.3 4.4 4.4 0 0 0 7 15z"/>';
const SMALL_SUN = '<circle cx="8" cy="8" r="3"/><path d="M8 2.2v1.3M2.2 8h1.3M3.9 3.9l.9.9M12.1 3.9l-.9.9M3.9 12.1l.9-.9"/>';
const SMALL_MOON = '<path d="M11.6 9.2A4.6 4.6 0 1 1 5.6 3.2a3.6 3.6 0 0 0 6 6z"/>';
const PART_CLOUD = '<path d="M9.5 20h8a3.6 3.6 0 0 0 .4-7.17A5 5 0 0 0 8.7 12a3.95 3.95 0 0 0 .8 8z"/>';

const ICONS = {
  clearDay: SUN,
  clearNight: MOON,
  partlyDay: SMALL_SUN + PART_CLOUD,
  partlyNight: SMALL_MOON + PART_CLOUD,
  cloudy: CLOUD,
  fog: '<path d="M4 9h16M3 13h18M5 17h14"/>',
  drizzle: CLOUD_HIGH + '<path d="M8.5 18.5v.01M12 19.5v.01M15.5 18.5v.01M10 21.5v.01M14 21.5v.01"/>',
  rain: CLOUD_HIGH + '<path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  snow: CLOUD_HIGH + '<path d="M8 17.6v2.8M6.8 18.3l2.4 1.4M6.8 19.7l2.4-1.4M15.5 17.6v2.8M14.3 18.3l2.4 1.4M14.3 19.7l2.4-1.4M11.75 20v2.6M10.6 20.6l2.3 1.4M10.6 22l2.3-1.4" stroke-width="1.2"/>',
  thunder: CLOUD_HIGH + '<path d="M12.5 15.5l-2 3.5h3l-2 3.5"/>',
};

/** WMO weather code -> { kind, text }. */
export function describeWeather(code, isDay = true) {
  const c = Number(code);
  if (c === 0) return { kind: isDay ? 'clearDay' : 'clearNight', text: 'Clear' };
  if (c === 1 || c === 2) return { kind: isDay ? 'partlyDay' : 'partlyNight', text: c === 1 ? 'Mostly clear' : 'Partly cloudy' };
  if (c === 3) return { kind: 'cloudy', text: 'Cloudy' };
  if (c === 45 || c === 48) return { kind: 'fog', text: 'Fog' };
  if (c >= 51 && c <= 57) return { kind: 'drizzle', text: 'Drizzle' };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { kind: 'rain', text: c >= 80 ? 'Showers' : 'Rain' };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { kind: 'snow', text: 'Snow' };
  if (c >= 95) return { kind: 'thunder', text: 'Thunderstorm' };
  return { kind: 'cloudy', text: 'Cloudy' };
}

export function weatherIcon(code, isDay) {
  const d = describeWeather(code, isDay);
  return svg(ICONS[d.kind], d.text);
}

// --- Interface icons ---
export const UI = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.5 7.5 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.5 7.5 0 0 0 2.6-1.5l2.3.9 2-3.4z"/>'),
  edit: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  home: svg('<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5"/>'),
  remove: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'),
  grip: svg('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>'),
  back: svg('<path d="M9 14l-5-5 5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
};
