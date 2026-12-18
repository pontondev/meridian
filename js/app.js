// Skeleton check: one live card for the device's time zone, so the
// deploy and Home Screen install can be verified before Phase 1 lands.
import { deviceTimeZone, formatClock, shortDate, devicePrefers12h } from './time.js';
import { sunElevation, skyColors, skyPhase } from './sun.js';
import { ZONE_COORDS, ZONE_LINKS } from './zones.js';

const app = document.getElementById('app');
const tz = deviceTimeZone();
const coords = ZONE_COORDS[tz] || ZONE_COORDS[ZONE_LINKS[tz]] || [0, 0];
const place = tz.split('/').pop().replace(/_/g, ' ');

function render() {
  const now = Date.now();
  const elevation = sunElevation(now, coords[0], coords[1]);
  const sky = skyColors(elevation);
  app.innerHTML = `
    <section class="hello" style="background: linear-gradient(180deg, ${sky.top}, ${sky.bottom})">
      <h1>${place}</h1>
      <div class="time num">${formatClock(now, tz, devicePrefers12h())}</div>
      <p>${shortDate(now, tz)} · ${skyPhase(elevation)} · sun ${elevation.toFixed(1)}°</p>
    </section>`;
}

render();
setInterval(render, 15_000);

// Offline support. Skipped on localhost so development edits show up
// immediately; add ?sw to the URL to test it locally.
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js');
}
