// The hour ruler: each city gets a strip of local-hour cells laid out on
// one shared absolute time axis. Dragging any strip pans all of them.
//
// Data model
//   t0        absolute time (ms) at x = 0 of every track
//   pxPerMs   scale: strip width / 24 hours
//   markerX   x of the fixed marker line (one-third across)
//   position  the instant under the marker: preview ?? now (continuous while dragging)
// Each track gets one CSS transform: translateX(markerX - (position - t0) * pxPerMs).
// Cells are built once; dragging never touches the DOM except that transform.

import { hourBoundaries, hourLabel, snapQuarter, HOUR, MINUTE } from './time.js';
import { sunElevation, cellColor } from './sun.js';

export const RANGE_BACK = 24 * HOUR; // how far back you can preview
export const RANGE_AHEAD = 48 * HOUR; // and how far ahead
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------------------------------------------------------------------------
// Pure helpers (tested in tests/cases.js)

/** Local-hour cells for a city between t0 and t1: [{ start, end, hour, weekday, color }]. */
export function buildCells(city, t0, t1) {
  const b = hourBoundaries(city.tz, t0 - 2 * HOUR, t1 + 2 * HOUR);
  const cells = [];
  for (let i = 0; i < b.length - 1; i++) {
    const start = b[i].t;
    const end = b[i + 1].t;
    cells.push({
      start, end,
      hour: b[i].hour,
      weekday: b[i].weekday,
      color: cellColor(sunElevation((start + end) / 2, city.lat, city.lon)),
    });
  }
  return cells;
}

/** Is local `hour` inside work hours? Handles overnight ranges (22 → 6). */
export function isWorkHour(hour, start, end) {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** Merge a city's work-hour cells into absolute intervals [{ start, end }]. */
export function workIntervals(cells, start, end) {
  const out = [];
  for (const c of cells) {
    if (!isWorkHour(c.hour, start, end)) continue;
    const last = out[out.length - 1];
    if (last && last.end === c.start) last.end = c.end;
    else out.push({ start: c.start, end: c.end });
  }
  return out;
}

/**
 * Sweep every city's work intervals and return the stretches of time with
 * at least one city at work: [{ start, end, count }], count = cities at work.
 */
export function overlapSegments(intervalsByCity) {
  const events = [];
  for (const list of intervalsByCity) {
    for (const iv of list) events.push([iv.start, 1], [iv.end, -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // ends before starts at the same instant
  const segs = [];
  let count = 0;
  let prev = null;
  for (const [t, d] of events) {
    if (prev !== null && t > prev && count > 0) {
      const last = segs[segs.length - 1];
      if (last && last.end === prev && last.count === count) last.end = t;
      else segs.push({ start: prev, end: t, count });
    }
    count += d;
    prev = t;
  }
  return segs;
}

/** The highest overlap count in [from, to) and the windows that reach it. */
export function bestWindows(segments, from, to) {
  const inRange = segments.filter((s) => s.end > from && s.start < to);
  const max = inRange.reduce((m, s) => Math.max(m, s.count), 0);
  return { count: max, windows: inRange.filter((s) => s.count === max) };
}

/** HTML for one track: colored cells, labels and work-hour outlines. */
export function trackHTML(cells, { t0, pxPerMs, hour12, work }) {
  const px = (ms) => ((ms - t0) * pxPerMs).toFixed(2);
  const cellW = HOUR * pxPerMs;
  const narrow = cellW < 24; // too tight for every label: show every third hour
  let html = '';
  for (const c of cells) {
    const midnight = c.hour === 0;
    const show = midnight || !narrow || c.hour % 3 === 0;
    const label = !show ? '' : midnight ? WEEKDAYS[c.weekday] : hourLabel(c.hour, hour12);
    html += `<div class="cell${midnight ? ' midnight' : ''}" style="left:${px(c.start)}px;width:${((c.end - c.start) * pxPerMs).toFixed(2)}px;background:${c.color}">${label ? `<span>${label}</span>` : ''}</div>`;
  }
  for (const w of work || []) {
    html += `<div class="work" style="left:${px(w.start)}px;width:${((w.end - w.start) * pxPerMs).toFixed(2)}px"></div>`;
  }
  html += '<div class="now-tick"></div>';
  return html;
}

// ---------------------------------------------------------------------------
// Gestures and animation

const easeOut = (k) => 1 - (1 - k) ** 3;

export class Ruler {
  /**
   * @param {HTMLElement} root  element that contains every .strip (event delegation)
   * @param {() => number} getNow
   * @param {(instant: number, live: boolean) => void} onChange  called when the
   *        displayed (15-minute-snapped) instant changes, or live mode toggles
   */
  constructor({ root, getNow = Date.now, onChange, reducedMotion }) {
    Object.assign(this, { root, getNow, onChange, reducedMotion });
    this.tracks = [];
    this.t0 = 0;
    this.pxPerMs = 1;
    this.markerX = 0;
    this.preview = null; // settled preview instant, or null = live ("now")
    this.visual = null; // continuous instant while dragging or animating
    this.drag = null;
    this.anim = 0;
    this.raf = 0;
    this.lastKey = null;
    root.addEventListener('pointerdown', (e) => this.down(e));
    root.addEventListener('pointermove', (e) => this.move(e));
    root.addEventListener('pointerup', (e) => this.up(e));
    root.addEventListener('pointercancel', () => this.cancel());
    root.addEventListener('lostpointercapture', () => this.cancel());
  }

  /** Install freshly built tracks and their geometry. */
  setTracks(tracks, { t0, pxPerMs, markerX }) {
    Object.assign(this, { tracks, t0, pxPerMs, markerX });
    this.refresh();
  }

  isLive() { return this.preview === null && this.visual === null; }

  /** Instant under the marker (continuous). */
  position() { return this.visual ?? this.preview ?? this.getNow(); }

  /** Instant shown on the cards: snapped while dragging, exact when live. */
  shown() {
    if (this.visual !== null) return snapQuarter(this.visual);
    return this.preview ?? this.getNow();
  }

  clamp(ms) {
    const now = this.getNow();
    return Math.min(now + RANGE_AHEAD, Math.max(now - RANGE_BACK, ms));
  }

  /** Move the tracks and tell the app if the displayed time changed. */
  paint(force = false) {
    const x = this.markerX - (this.position() - this.t0) * this.pxPerMs;
    const transform = `translate3d(${x.toFixed(2)}px,0,0)`;
    for (const t of this.tracks) t.style.transform = transform;
    const live = this.isLive();
    const shown = this.shown();
    const key = live ? 'live' : shown;
    if (force || key !== this.lastKey) {
      this.lastKey = key;
      this.onChange(shown, live);
    }
  }

  /** Repaint and re-render cards (e.g. once a minute in live mode). */
  refresh() { this.paint(true); }

  schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.paint();
    });
  }

  stopAnimation() {
    if (this.anim) cancelAnimationFrame(this.anim);
    this.anim = 0;
  }

  /** Jump or glide to `target` (absolute ms), or back to live when null/near now. */
  goTo(target, animate = true) {
    this.stopAnimation();
    const now = this.getNow();
    const live = target === null || Math.abs(target - now) < 7.5 * MINUTE;
    const end = live ? now : this.clamp(snapQuarter(target));
    const finish = () => {
      this.visual = null;
      this.preview = live ? null : end;
      this.root.classList.remove('dragging');
      this.paint();
    };
    const from = this.position();
    if (!animate || this.reducedMotion() || Math.abs(end - from) < MINUTE) {
      finish();
      return;
    }
    const startTime = performance.now();
    const duration = Math.min(450, 180 + Math.abs(end - from) / HOUR * 20);
    const step = (t) => {
      const k = Math.min(1, (t - startTime) / duration);
      this.visual = from + (end - from) * easeOut(k);
      if (k < 1) {
        this.paint();
        this.anim = requestAnimationFrame(step);
      } else {
        this.anim = 0;
        finish();
      }
    };
    this.anim = requestAnimationFrame(step);
  }

  /** Step the preview by whole minutes (arrow keys). */
  nudge(minutes) {
    const base = this.preview ?? snapQuarter(this.getNow());
    this.goTo(base + minutes * MINUTE, false);
  }

  down(e) {
    const strip = e.target.closest('.strip');
    if (!strip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.stopAnimation();
    const pos = this.position();
    if (this.visual !== null) this.visual = pos; // catch a gliding ruler
    this.drag = { id: e.pointerId, strip, x0: e.clientX, base: pos, moved: false, samples: [[e.clientX, e.timeStamp]] };
    try { strip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      d.x0 = e.clientX; // start from here so the ruler doesn't jump
      this.root.classList.add('dragging');
    }
    this.visual = this.clamp(d.base - (e.clientX - d.x0) / this.pxPerMs);
    d.samples.push([e.clientX, e.timeStamp]);
    if (d.samples.length > 6) d.samples.shift();
    this.schedule();
  }

  up(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.moved) {
      // A tap jumps to the tapped time.
      const rect = d.strip.getBoundingClientRect();
      this.goTo(this.position() + (e.clientX - rect.left - this.markerX) / this.pxPerMs);
      return;
    }
    // Release velocity in px/ms from the last ~100 ms of movement.
    const recent = d.samples.filter((s) => e.timeStamp - s[1] < 100);
    const first = recent[0] || d.samples[0];
    const dt = e.timeStamp - first[1];
    const v = dt > 0 ? (e.clientX - first[0]) / dt : 0;
    if (!this.reducedMotion() && Math.abs(v) > 0.3) this.glide(v);
    else this.goTo(this.visual);
  }

  cancel() {
    if (!this.drag) return;
    const moved = this.drag.moved;
    this.drag = null;
    if (moved) this.goTo(this.visual);
  }

  /** Momentum after a flick, then snap to the nearest 15 minutes. */
  glide(vPx) {
    let v = -vPx / this.pxPerMs; // time velocity, ms per ms
    let last = performance.now();
    const step = (t) => {
      const dt = Math.min(32, t - last);
      last = t;
      const next = this.clamp(this.visual + v * dt);
      const hitEdge = next !== this.visual + v * dt;
      this.visual = next;
      v *= 0.94 ** (dt / 16);
      this.paint();
      if (hitEdge || Math.abs(v * this.pxPerMs) < 0.05) {
        this.anim = 0;
        this.goTo(this.visual);
      } else {
        this.anim = requestAnimationFrame(step);
      }
    };
    this.anim = requestAnimationFrame(step);
  }
}
