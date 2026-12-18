// Service worker: keeps the app shell cached so Meridian opens offline.
// The deploy workflow replaces __VERSION__ with the commit id, so every
// deploy gets a fresh cache and old caches are deleted automatically.
const VERSION = '__VERSION__';
const CACHE = `meridian-${VERSION}`;

// Paths are relative to this file, so they work under /meridian/ too.
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/time.js',
  './js/sun.js',
  './js/zones.js',
  './js/cities.js',
  './js/ruler.js',
  './js/weather.js',
  './js/icons.js',
  './js/storage.js',
  './js/version.js',
  './fonts/manrope-latin.woff2',
  './fonts/manrope-latin-ext.woff2',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('meridian-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only handle our own files. Weather and city search go straight to the
  // network; js/weather.js keeps its own cache for offline use.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Any page load (including ones with #setup=... links) gets the cached app.
    event.respondWith(
      caches.match('./index.html').then((hit) => hit || fetch(req)),
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    }),
  );
});
