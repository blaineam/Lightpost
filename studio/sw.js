// Keeps the editor working without a connection. Network first, so updates
// arrive as soon as you are online; the saved copy answers when you are not.

const CACHE = 'porchlight-editor-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const list = await fetch('manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : []));
      await cache.addAll(['./', ...list.map((name) => `../${name}`)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Only the editor's own files: never GitHub requests or anything with a token.
  const own = url.origin === self.location.origin && /\/(studio|engine)\//.test(url.pathname) && !/\/(project|config)\.json$/.test(url.pathname);
  if (event.request.method !== 'GET' || !own) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) await cache.put(event.request, fresh.clone());
        return fresh;
      } catch (error) {
        const saved = await cache.match(event.request, { ignoreSearch: true });
        if (saved) return saved;
        throw error;
      }
    })(),
  );
});
