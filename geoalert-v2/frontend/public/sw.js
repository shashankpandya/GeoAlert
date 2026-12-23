/* GeoAlert service worker — keeps the app shell available offline.
   Never caches API calls: alert data must always be live (offline alerts come from IndexedDB). */
const VERSION = 'v1';
const PAGES = 'geoalert-pages-' + VERSION;
const ASSETS = 'geoalert-assets-' + VERSION;
const OFFLINE_URLS = ['/', '/crisis', '/map', '/status'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(PAGES).then((c) => Promise.allSettled(OFFLINE_URLS.map((u) => c.add(u)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('geoalert-') && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // APIs, tiles, NASA: always network
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // Network first so alert pages are fresh; fall back to the last copy when offline.
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match('/crisis') || caches.match('/')))
    );
    return;
  }

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/maplibre/') || /\.(png|svg|ico|woff2?)$/.test(url.pathname)) {
    e.respondWith(
      caches.open(ASSETS).then((c) => c.match(req).then((hit) => {
        const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      }))
    );
  }
});
