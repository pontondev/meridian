// Meridian: wires the state, the cards, the ruler and the sheets together.
import {
  HOUR, MINUTE, clockParts, dayDiff, relativeDayLabel, offsetMinutes, formatOffset,
  formatClock, formatDuration, shortDate, weekdayName, deviceTimeZone, devicePrefers12h,
  hourLabel,
} from './time.js';
import { sunPosition, skyColors, skyPhase, moonPhase, moonLitPath } from './sun.js';
import { defaultCities, searchOffline, searchOnline } from './cities.js';
import { loadState, saveState, DEFAULT_SETTINGS, decodeSetup, setupLink } from './storage.js';
import { cachedWeather, fetchWeather, weatherIsStale, weatherAt, formatTemp } from './weather.js';
import { weatherIcon, describeWeather, UI } from './icons.js';
import {
  Ruler, buildCells, workIntervals, overlapSegments, bestWindows, trackHTML,
  RANGE_BACK, RANGE_AHEAD,
} from './ruler.js';
import { VERSION } from './version.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------------------
// State

const state = loadState() || {
  cities: defaultCities(deviceTimeZone()),
  settings: { ...DEFAULT_SETTINGS, hour12: devicePrefers12h() },
};
let weather = cachedWeather(state.cities);
let cardRefs = []; // per city: DOM nodes updated on every time change
let builtAt = 0; // when the strips were last built
let stripWidth = 0;

const home = () => state.cities[0];
const save = () => saveState(state);

// ---------------------------------------------------------------------------
// Cards

const cardsEl = $('#cards');

function cardHTML(city, i) {
  return `
  <article class="card" data-id="${esc(city.id)}">
    <div class="sky" aria-hidden="true">
      <div class="stars"></div>
      <svg class="moon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" class="moon-dark"/><path class="moon-lit"/></svg>
      <div class="sun"></div>
    </div>
    <div class="card-top">
      <div class="place">
        <h2 class="name">${esc(city.name)}</h2>
        <span class="country">${esc([city.region, city.country].filter(Boolean).join(', '))}</span>
      </div>
      <div class="wx"><span class="wx-icon"></span><span class="wx-temp num"></span></div>
    </div>
    <div class="clock num"><span class="time"></span><span class="ampm"></span></div>
    <div class="meta">${i === 0 ? '<span class="badge">Home</span>' : ''}<span class="meta-text"></span></div>
    <div class="strip" aria-hidden="true"><div class="track"></div><div class="marker"></div></div>
  </article>`;
}

function renderCards() {
  cardsEl.innerHTML = state.cities.map(cardHTML).join('');
  cardRefs = [...cardsEl.children].map((el, i) => ({
    city: state.cities[i],
    el,
    sky: $('.sky', el),
    sun: $('.sun', el),
    moonLit: $('.moon-lit', el),
    time: $('.time', el),
    ampm: $('.ampm', el),
    meta: $('.meta-text', el),
    wxIcon: $('.wx-icon', el),
    wxTemp: $('.wx-temp', el),
    track: $('.track', el),
  }));
  buildStrips();
}

/** Update every card for the displayed instant. Runs at most once per
 *  15-minute step while dragging, and once a minute when live. */
function updateCards(instant, live) {
  const { hour12, unit } = state.settings;
  const homeTz = home().tz;
  const homeOffset = offsetMinutes(instant, homeTz);
  const phase = moonPhase(instant);
  const litPath = moonLitPath(phase);

  cardRefs.forEach((r, i) => {
    const c = r.city;
    const clock = clockParts(instant, c.tz, hour12);
    r.time.textContent = clock.time;
    r.ampm.textContent = clock.suffix;

    const rel = relativeDayLabel(dayDiff(instant, c.tz, homeTz));
    r.meta.textContent = i === 0
      ? shortDate(instant, c.tz)
      : `${rel} · ${formatOffset(offsetMinutes(instant, c.tz) - homeOffset)}`;

    // Sky: gradient from sun elevation, sun disc above the horizon,
    // moon and stars fading in as it gets dark.
    const { elevation, hourAngle } = sunPosition(instant, c.lat, c.lon);
    const sky = skyColors(elevation);
    r.sky.style.background = `linear-gradient(180deg, ${sky.top} 0%, ${sky.bottom} 100%)`;
    const night = Math.min(1, Math.max(0, (-elevation - 2) / 10));
    const sunX = 58 + (Math.max(-110, Math.min(110, hourAngle)) / 110) * 32; // % across: east → west
    const sunY = 124 - (Math.max(-12, Math.min(90, elevation)) / 90) * 100; // px down; 124 = horizon
    r.el.style.setProperty('--sun-x', `${sunX.toFixed(1)}%`);
    r.el.style.setProperty('--sun-y', `${sunY.toFixed(1)}px`);
    r.el.style.setProperty('--night', night.toFixed(2));
    r.el.style.setProperty('--sun-o', Math.min(1, Math.max(0, (elevation + 2) / 4)).toFixed(2));
    r.moonLit.setAttribute('d', litPath);
    r.el.classList.toggle('south', c.lat < 0); // moon looks mirrored south of the equator

    // Weather: live reading, or the forecast for the previewed hour.
    const w = weatherAt(weather.get(c.id), instant, live);
    if (w) {
      r.wxIcon.innerHTML = weatherIcon(w.code, elevation > -0.8);
      r.wxTemp.textContent = formatTemp(w.temp, unit);
    } else {
      r.wxIcon.innerHTML = '';
      r.wxTemp.textContent = '';
    }

    const wxText = w ? `, ${describeWeather(w.code).text} ${formatTemp(w.temp, unit)}` : '';
    r.el.setAttribute('aria-label',
      `${c.name}: ${formatClock(instant, c.tz, hour12)}, ${i === 0 ? 'home' : r.meta.textContent}, ${skyPhase(elevation)}${wxText}`);
  });

  updatePreviewControls(instant, live);
}

// ---------------------------------------------------------------------------
// Strips (hour ruler)

const overlapEl = $('#overlap');
const overlapTrack = $('.track', overlapEl);
const overlapText = $('#overlap-text');

function buildStrips() {
  const strip = $('.strip', cardsEl) || $('.strip', overlapEl);
  stripWidth = strip ? strip.clientWidth : 0;
  if (!stripWidth) return;
  const now = Date.now();
  const pxPerMs = stripWidth / (24 * HOUR);
  const markerX = Math.round(stripWidth / 3);
  // Cover the whole preview range plus a screen's width on either side.
  const t0 = Math.floor((now - RANGE_BACK) / HOUR) * HOUR - 10 * HOUR;
  const t1 = now + RANGE_AHEAD + 18 * HOUR;
  const { hour12, workStart, workEnd, showWork } = state.settings;

  const intervals = [];
  for (const r of cardRefs) {
    const cells = buildCells(r.city, t0, t1);
    const work = workIntervals(cells, workStart, workEnd);
    intervals.push(work);
    r.track.innerHTML = trackHTML(cells, { t0, pxPerMs, hour12, work: showWork ? work : [] });
  }
  document.documentElement.style.setProperty('--marker-x', `${markerX}px`);

  // Shared "best time" track.
  const tracks = cardRefs.map((r) => r.track);
  const showOverlap = showWork && state.cities.length > 1;
  overlapEl.hidden = !showOverlap;
  if (showOverlap) {
    renderOverlap(intervals, { t0, pxPerMs, now });
    tracks.push(overlapTrack);
  }

  // Place the "now" tick on every track.
  for (const t of tracks) {
    const tick = $('.now-tick', t);
    if (tick) tick.style.left = `${((now - t0) * pxPerMs).toFixed(2)}px`;
  }
  builtAt = now;
  ruler.setTracks(tracks, { t0, pxPerMs, markerX });
}

function renderOverlap(intervals, { t0, pxPerMs, now }) {
  const n = state.cities.length;
  const segs = overlapSegments(intervals);
  const px = (ms) => ((ms - t0) * pxPerMs).toFixed(2);
  const { count, windows } = bestWindows(segs, now - HOUR, now + RANGE_AHEAD);
  let html = '';
  // Faint home-hour grid so the bands have context.
  for (const c of buildCells(home(), t0, now + RANGE_AHEAD + 18 * HOUR)) {
    html += `<div class="grid${c.hour === 0 ? ' midnight' : ''}" style="left:${px(c.start)}px">${c.hour % 6 === 0 ? `<span>${c.hour === 0 ? weekdayName(c.start, home().tz) : hourLabel(c.hour, state.settings.hour12)}</span>` : ''}</div>`;
  }
  if (count >= 2) {
    for (const s of segs.filter((x) => x.count === count)) {
      html += `<div class="band${count === n ? ' all' : ''}" style="left:${px(s.start)}px;width:${((s.end - s.start) * pxPerMs).toFixed(2)}px"></div>`;
    }
  }
  html += '<div class="now-tick"></div>';
  overlapTrack.innerHTML = html;

  // Caption: the next best window, in home time.
  const next = windows.find((w) => w.end > now);
  if (count < 2 || !next) {
    overlapText.textContent = 'No shared work hours in the next 2 days';
    return;
  }
  const tz = home().tz;
  const { hour12 } = state.settings;
  const sameDay = shortDate(next.start, tz) === shortDate(now, tz);
  const startLabel = next.start <= now ? 'Now' : formatClock(next.start, tz, hour12);
  const range = `${sameDay ? '' : `${weekdayName(next.start, tz)} `}${startLabel}–${formatClock(next.end, tz, hour12)}`;
  overlapText.textContent = count === n
    ? `All ${n}: ${range}`
    : `Best ${count} of ${n}: ${range}`;
}

// ---------------------------------------------------------------------------
// Preview controls (dock)

const previewRow = $('#preview-row');
const nowOffset = $('#now-offset');
const slider = $('#time-slider');

function updatePreviewControls(instant, live) {
  previewRow.hidden = live;
  document.body.classList.toggle('previewing', !live);
  const minutes = live ? 0 : Math.round((instant - Date.now()) / MINUTE);
  nowOffset.textContent = formatDuration(minutes);
  if (document.activeElement !== slider || live) slider.value = String(Math.round(minutes / 15) * 15);
  slider.setAttribute('aria-valuetext', live
    ? `Now, ${formatClock(instant, home().tz, state.settings.hour12)} in ${home().name}`
    : `${formatDuration(minutes)}, ${shortDate(instant, home().tz)} ${formatClock(instant, home().tz, state.settings.hour12)} in ${home().name}`);
}

/** Plain-text summary for "Copy times". */
function timesText(instant) {
  const homeTz = home().tz;
  const { hour12 } = state.settings;
  const parts = state.cities.map((c) => {
    const d = dayDiff(instant, c.tz, homeTz);
    return `${c.name} ${formatClock(instant, c.tz, hour12)}${d ? ` (${weekdayName(instant, c.tz)})` : ''}`;
  });
  return `${shortDate(instant, homeTz)} — ${parts.join(' · ')}`;
}

// ---------------------------------------------------------------------------
// Ruler

const ruler = new Ruler({
  root: document.body,
  onChange: updateCards,
  reducedMotion: () => motionQuery.matches,
});

slider.addEventListener('input', () => {
  const m = Number(slider.value);
  ruler.goTo(m === 0 ? null : Date.now() + m * MINUTE, false);
});

$('#btn-now').addEventListener('click', () => ruler.goTo(null));
$('#btn-copy').addEventListener('click', async () => {
  const ok = await copyText(timesText(ruler.shown()));
  toast(ok ? 'Times copied' : 'Couldn’t copy');
});

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    ruler.nudge((e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 60 : 15));
  } else if (e.key === 'Escape' || e.key === 'Home') {
    ruler.goTo(null);
  }
});

// ---------------------------------------------------------------------------
// Weather

let weatherBusy = false;
async function refreshWeather(force = false) {
  if (weatherBusy || !navigator.onLine) return;
  if (!force && !weatherIsStale(state.cities)) return;
  weatherBusy = true;
  try {
    weather = await fetchWeather(state.cities);
    ruler.refresh();
  } catch {
    // Offline or the service is down: keep showing the cached reading.
  } finally {
    weatherBusy = false;
  }
}

// ---------------------------------------------------------------------------
// Clock tick and lifecycle

let lastMinute = 0;
function tick() {
  const now = Date.now();
  const minute = Math.floor(now / MINUTE);
  if (minute === lastMinute) return;
  lastMinute = minute;
  if (now - builtAt > 30 * MINUTE) buildStrips(); // keep the "now" tick and range fresh
  else ruler.refresh();
  if (minute % 5 === 0) refreshWeather(); // fetches only once the 30-minute cache is stale
}
setInterval(tick, 1000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  lastMinute = 0;
  tick();
  refreshWeather();
});
window.addEventListener('online', () => refreshWeather());

new ResizeObserver(() => {
  const strip = $('.strip', cardsEl);
  if (strip && strip.clientWidth !== stripWidth) buildStrips();
}).observe(cardsEl);

// ---------------------------------------------------------------------------
// Sheets: shared helpers

function openSheet(dlg) {
  dlg.showModal();
}
for (const dlg of document.querySelectorAll('dialog')) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
  });
}

let toastTimer = 0;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }
}

/** Apply a change to the city list: save, redraw, fetch missing weather. */
function citiesChanged() {
  save();
  weather = cachedWeather(state.cities);
  renderCards();
  refreshWeather();
}

// ---------------------------------------------------------------------------
// Add a city

const addDlg = $('#dlg-add');
const searchInput = $('#search-input');
const searchResults = $('#search-results');
const searchNote = $('#search-note');
let results = [];
let searchTimer = 0;
let searchAbort = null;

function showResults(list, note = '') {
  results = list;
  searchNote.textContent = note;
  const have = new Set(state.cities.map((c) => c.id));
  searchResults.innerHTML = list.slice(0, 30).map((c, i) => `
    <li><button class="result" data-i="${i}" ${have.has(c.id) ? 'disabled' : ''}>
      <span class="result-name">${esc(c.name)}</span>
      <span class="result-sub">${esc([c.region, c.country].filter(Boolean).join(', '))}${have.has(c.id) ? ' · added' : ''}</span>
    </button></li>`).join('');
}

function runSearch() {
  const q = searchInput.value;
  showResults(searchOffline(q), q.trim() ? '' : 'Popular cities');
  clearTimeout(searchTimer);
  searchAbort?.abort();
  if (q.trim().length < 2) return;
  searchTimer = setTimeout(async () => {
    searchAbort = new AbortController();
    try {
      const online = await searchOnline(q, searchAbort.signal);
      if (searchInput.value !== q) return;
      showResults(online.length ? online : searchOffline(q), online.length ? '' : 'No matches found');
    } catch (err) {
      if (err.name !== 'AbortError') searchNote.textContent = 'Offline: showing built-in cities only';
    }
  }, 300);
}

searchInput.addEventListener('input', runSearch);
searchResults.addEventListener('click', (e) => {
  const btn = e.target.closest('.result');
  if (!btn) return;
  const city = results[Number(btn.dataset.i)];
  if (!city || state.cities.some((c) => c.id === city.id)) return;
  state.cities.push(city);
  citiesChanged();
  addDlg.close();
  toast(`Added ${city.name}`);
  requestAnimationFrame(() => cardsEl.lastElementChild?.scrollIntoView({ behavior: motionQuery.matches ? 'auto' : 'smooth', block: 'nearest' }));
});

$('#btn-add').addEventListener('click', () => {
  searchInput.value = '';
  runSearch();
  openSheet(addDlg);
  searchInput.focus();
});

// ---------------------------------------------------------------------------
// Edit cities: drag to reorder (with up/down fallback), set home, remove

const editDlg = $('#dlg-edit');
const editList = $('#edit-list');

function renderEditList() {
  const n = state.cities.length;
  editList.innerHTML = state.cities.map((c, i) => `
    <li class="edit-row" data-id="${esc(c.id)}">
      <button class="icon-btn danger" data-act="remove" aria-label="Remove ${esc(c.name)}" ${n === 1 ? 'disabled' : ''}>${UI.remove}</button>
      <span class="edit-name">${esc(c.name)}${i === 0 ? ' <span class="badge solid">Home</span>' : ''}<span class="result-sub">${esc(c.country)}</span></span>
      ${i === 0 ? '' : `<button class="icon-btn" data-act="home" aria-label="Set ${esc(c.name)} as home">${UI.home}</button>`}
      <button class="icon-btn" data-act="up" aria-label="Move ${esc(c.name)} up" ${i === 0 ? 'disabled' : ''}>${UI.up}</button>
      <button class="icon-btn" data-act="down" aria-label="Move ${esc(c.name)} down" ${i === n - 1 ? 'disabled' : ''}>${UI.down}</button>
      <span class="grip" aria-hidden="true">${UI.grip}</span>
    </li>`).join('');
}

function moveCity(from, to) {
  if (to < 0 || to >= state.cities.length || from === to) return;
  const [c] = state.cities.splice(from, 1);
  state.cities.splice(to, 0, c);
  citiesChanged();
  renderEditList();
}

editList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const i = state.cities.findIndex((c) => c.id === btn.closest('.edit-row').dataset.id);
  const act = btn.dataset.act;
  if (act === 'up') moveCity(i, i - 1);
  else if (act === 'down') moveCity(i, i + 1);
  else if (act === 'home') { moveCity(i, 0); toast(`${state.cities[0].name} is now home`); }
  else if (act === 'remove' && state.cities.length > 1) {
    state.cities.splice(i, 1);
    citiesChanged();
    renderEditList();
  }
  // Keep focus inside the sheet after the list is redrawn.
  const row = editList.children[Math.min(i, editList.children.length - 1)];
  $(`[data-act="${act}"]`, row || editList)?.focus?.();
});

// Drag to reorder: move the row element live, commit the order on release.
let reorder = null;
editList.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.grip');
  if (!grip) return;
  e.preventDefault();
  const row = grip.closest('.edit-row');
  row.classList.add('lifting');
  grip.setPointerCapture(e.pointerId);
  reorder = { row, grip, id: e.pointerId, startY: e.clientY, startTop: row.offsetTop };
});
editList.addEventListener('pointermove', (e) => {
  if (!reorder || e.pointerId !== reorder.id) return;
  const { row } = reorder;
  // Rows are the same height, so the pointer's y gives the target slot.
  const rows = [...editList.children];
  const y = e.clientY - editList.getBoundingClientRect().top;
  const target = Math.max(0, Math.min(rows.length - 1, Math.floor(y / row.offsetHeight)));
  const current = rows.indexOf(row);
  if (target === current) return;
  const others = rows.filter((r) => r !== row);
  if (target >= others.length) editList.append(row);
  else editList.insertBefore(row, others[target]);
});
const endReorder = () => {
  if (!reorder) return;
  reorder.row.classList.remove('lifting');
  reorder = null;
  const order = [...editList.children].map((li) => li.dataset.id);
  const before = state.cities.map((c) => c.id).join('|');
  if (order.join('|') !== before) {
    state.cities.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    citiesChanged();
  }
  renderEditList();
};
editList.addEventListener('pointerup', endReorder);
editList.addEventListener('pointercancel', endReorder);

$('#btn-edit').addEventListener('click', () => {
  renderEditList();
  openSheet(editDlg);
});

// ---------------------------------------------------------------------------
// Settings

const settingsDlg = $('#dlg-settings');
const form = $('#settings-form');

for (const name of ['workStart', 'workEnd']) {
  form.elements[name].innerHTML = Array.from({ length: 24 }, (_, h) =>
    `<option value="${h}">${String(h).padStart(2, '0')}:00</option>`).join('');
}

function fillSettings() {
  const s = state.settings;
  form.elements.hour12.value = s.hour12 ? '1' : '0';
  form.elements.unit.value = s.unit;
  form.elements.showWork.checked = s.showWork;
  form.elements.workStart.value = String(s.workStart);
  form.elements.workEnd.value = String(s.workEnd);
}

form.addEventListener('change', (e) => {
  if (e.target.id === 'import-input') return;
  const s = state.settings;
  s.hour12 = form.elements.hour12.value === '1';
  s.unit = form.elements.unit.value;
  s.showWork = form.elements.showWork.checked;
  s.workStart = Number(form.elements.workStart.value);
  s.workEnd = Number(form.elements.workEnd.value);
  save();
  buildStrips();
});
form.addEventListener('submit', (e) => e.preventDefault());

$('#btn-settings').addEventListener('click', () => {
  fillSettings();
  $('#import-input').value = '';
  openSheet(settingsDlg);
});

$('#btn-copy-setup').addEventListener('click', async () => {
  const ok = await copyText(setupLink(state, location.href));
  toast(ok ? 'Setup link copied' : 'Couldn’t copy');
});

function applySetup(data) {
  state.cities = data.cities;
  state.settings = data.settings;
  citiesChanged();
}

$('#btn-import').addEventListener('click', () => {
  const data = decodeSetup($('#import-input').value);
  if (!data) {
    toast('That doesn’t look like a setup link');
    return;
  }
  if (!confirm(`Replace your list with ${data.cities.length} cities from this link?`)) return;
  applySetup(data);
  fillSettings();
  settingsDlg.close();
  toast('Setup imported');
});

// ---------------------------------------------------------------------------
// Start

$('#btn-edit').innerHTML = UI.edit;
$('#btn-add').innerHTML = UI.plus;
$('#btn-settings').innerHTML = UI.gear;
for (const b of document.querySelectorAll('.sheet-head .icon-btn[data-close]')) b.innerHTML = UI.close;
$('#btn-now .pill-icon').innerHTML = UI.back;
$('#btn-copy .pill-icon').innerHTML = UI.copy;
$('.search-icon').innerHTML = UI.search;
$('#app-version').textContent = `Version ${VERSION.startsWith('__') ? 'dev' : VERSION}`;

// A setup link opened in this browser: offer to import it.
function importFromHash() {
  if (!location.hash.includes('setup=')) return false;
  const data = decodeSetup(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  if (!data || !confirm(`Load ${data.cities.length} cities from this setup link? This replaces your current list.`)) return false;
  state.cities = data.cities;
  state.settings = data.settings;
  return true;
}
window.addEventListener('hashchange', () => {
  if (importFromHash()) {
    citiesChanged();
    toast('Setup imported');
  }
});
importFromHash();

save();
renderCards();
refreshWeather();

// Offline support. Skipped on localhost so development edits show up
// immediately; add ?sw to the URL to test it locally.
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js');
}
