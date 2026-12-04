const CACHE = 'alkitab-reader-v2';
const SHELL = ['./reader.html', './reader.css', './reader.js', './reader-sample.json',
  './reader-plans.mjs', './reader-bookmarks.mjs', './reader-search-worker.js', './reader-search-core.mjs'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const current = await caches.open(CACHE);
    for (const name of await caches.keys()) {
      if (!name.startsWith('alkitab-reader-') || name === CACHE) continue;
      const old = await caches.open(name);
      for (const request of await old.keys()) {
        if (!new URL(request.url).pathname.includes('/reader-data/')) continue;
        const response = await old.match(request);
        if (response) try { await current.put(request, response); } catch { /* Storage may be full. */ }
      }
      await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL('reader', self.registration.scope).pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request);
    try {
      const response = await fetch(event.request);
      if (response.ok) {
        try { await cache.put(event.request, response.clone()); } catch { /* Storage quota may be full. */ }
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })());
});
