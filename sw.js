// cadence-databases — AGPL-3.0-or-later
// Service worker: network first (always fresh when online), cache fallback for offline use.
const CACHE = 'cdb-v1';
const BASE = new URL('./', self.location).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE, BASE + 'index.html'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // cdb-public: the offline copy of Base La Bède (public-data.js), kept across updates
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'cdb-public').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE) || url.pathname.includes('__proxy')) return;
  // Cadence's recognition widget: its page is a navigation of its own (an iframe), which must not be
  // cached as the app's index.html; its files (several MB) are left to the browser's own cache.
  if (url.pathname.startsWith(BASE + 'vendor/cadence-embed/')) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? BASE + 'index.html' : req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req.mode === 'navigate' ? BASE + 'index.html' : req);
        return hit || (req.mode === 'navigate' ? caches.match(BASE + 'index.html') : Response.error());
      }),
  );
});
