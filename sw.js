// Network first, cache fallback: updates show up right away, app still opens offline.
const CACHE = 'gym-v34';
const FILES = ['./', 'index.html', 'theme.css', 'app.css', 'exercises.js', 'muscles.js', 'body3d.js', 'body2.bin', 'app.js', 'devcodes.js', 'manifest.webmanifest', 'icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
