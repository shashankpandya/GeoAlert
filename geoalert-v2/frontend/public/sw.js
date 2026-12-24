/* GeoAlert service worker.
   Alert data and pages: network first, saved copy only when the network fails or is very slow.
   Shell, assets and fonts: saved copy first, refreshed in the background.
   A saved copy is always marked with the time it was taken. */
const VERSION = 'v2';
const PAGES = 'geoalert-pages-' + VERSION;
const DATA = 'geoalert-data-' + VERSION;
const ASSETS = 'geoalert-assets-' + VERSION;
const OFFLINE_URLS = ['/crisis', '/', '/map', '/status', '/privacy'];
const STAMP = 'x-geoalert-cached-at';
const OFFLINE = 'x-geoalert-offline';
const SLOW_MS = 8000;

/* Stores a copy that remembers when it was taken. */
async function save(cacheName, key, res) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, new Date().toISOString());
  const body = await res.blob();
  const cache = await caches.open(cacheName);
  await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
}

async function tell(clientId, message) {
  const list = clientId ? [await self.clients.get(clientId)] : await self.clients.matchAll({ type: 'window' });
  for (const c of list) if (c) c.postMessage(message);
}

function banner(cachedAt) {
  return '<div role="alert" data-offline-copy="' + cachedAt + '" style="background:#92400e;color:#fff;padding:10px 14px;' +
    'font:600 15px system-ui,sans-serif;text-align:center">Offline copy from <time datetime="' + cachedAt + '">' +
    cachedAt.slice(0, 16).replace('T', ' ') + ' UTC</time>. Alerts may be out of date.</div>';
}

async function markOffline(hit, url) {
  const headers = new Headers(hit.headers);
  const cachedAt = headers.get(STAMP) || new Date(0).toISOString();
  headers.set(OFFLINE, cachedAt);
  // /crisis is plain HTML with no framework, so the warning is written straight into the page.
  if (url.pathname === '/crisis' && (headers.get('content-type') || '').includes('text/html')) {
    const html = (await hit.text()).replace(/<body[^>]*>/i, (tag) => tag + banner(cachedAt));
    headers.delete('content-length');
    return new Response(html, { status: hit.status, headers });
  }
  return new Response(hit.body, { status: hit.status, headers });
}

async function networkFirst(event, cacheName) {
  const req = event.request;
  const url = new URL(req.url);
  const isNav = req.mode === 'navigate';

  const network = fetch(req).then((res) => {
    if (res.ok) event.waitUntil(save(cacheName, req, res.clone()).catch(() => {}));
    return res;
  });
  const cached = () => caches.match(req, { cacheName }).then((hit) =>
    hit || (isNav ? caches.match(url.pathname, { cacheName }).then((h) => h || caches.match('/crisis', { cacheName })) : undefined));

  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(() => resolve(null), SLOW_MS); });
  let res = null;
  try { res = await Promise.race([network, slow]); } catch { res = null; }
  clearTimeout(timer);

  if (res && res.status < 500) {
    if (!isNav) event.waitUntil(tell(event.clientId, { type: 'geoalert:live', url: url.pathname }));
    return res;
  }

  // An unsaved page goes to Crisis Mode by redirect, so it arrives with its offline banner.
  if (isNav && url.pathname !== '/crisis' && !(await caches.match(req, { cacheName })) && !(await caches.match(url.pathname, { cacheName }))
      && (await caches.match('/crisis', { cacheName }))) {
    return Response.redirect('/crisis', 302);
  }
  const hit = await cached();
  if (!hit) return res || network; // nothing saved: let the real answer or the real error through

  event.waitUntil(network.catch(() => {}));
  const cachedAt = hit.headers.get(STAMP);
  const message = { type: 'geoalert:offline-copy', url: url.pathname, cachedAt };
  if (isNav) {
    // The page is not listening yet; send once it has had time to start.
    event.waitUntil(new Promise((r) => setTimeout(r, 1500)).then(() => tell(event.resultingClientId, message)));
  } else {
    event.waitUntil(tell(event.clientId, message));
  }
  return markOffline(hit, url);
}

function staleWhileRevalidate(event) {
  const req = event.request;
  const refresh = fetch(req).then((res) => {
    if (res.ok) event.waitUntil(save(ASSETS, req, res.clone()).catch(() => {}));
    return res;
  });
  return caches.match(req, { cacheName: ASSETS }).then((hit) => {
    if (hit) { event.waitUntil(refresh.catch(() => {})); return hit; }
    return refresh;
  });
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    Promise.allSettled(OFFLINE_URLS.map((u) => fetch(u).then((res) => (res.ok ? save(PAGES, u, res) : null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  const keep = [PAGES, DATA, ASSETS];
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('geoalert-') && !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // map tiles and other sites go straight to the network
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin')) return;

  if (url.pathname === '/api/alerts' || url.pathname === '/v1/health') return e.respondWith(networkFirst(e, DATA));
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') return e.respondWith(networkFirst(e, PAGES));
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/maplibre/') ||
      url.pathname === '/manifest.json' || /\.(png|svg|ico|woff2?|css|js)$/.test(url.pathname)) {
    return e.respondWith(staleWhileRevalidate(e));
  }
});
