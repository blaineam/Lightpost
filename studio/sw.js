// Keeps the editor working without a connection. Network first, so updates
// arrive as soon as you are online; the saved copy answers when you are not.

// Filled in when the editor is exported to a host that keeps scripts for long.
const VERSION = '';
const CACHE = `lightpost-editor-v1${VERSION && `-${VERSION}`}`;
const current = (name) => (VERSION && /\.(m?js|css)$/.test(name) ? `${name}?v=${VERSION}` : name);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const list = await fetch('manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : []));
      // Sample photos are saved when first seen; there is no need to fetch all.
      await cache.addAll(['./', ...list.filter((name) => !name.startsWith('studio/samples/')).map((name) => `../${current(name)}`)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => event.waitUntil(
  (async () => {
    for (const name of await caches.keys()) {
      if (/^(lightpost|pathlight|porchlight)-editor-/.test(name) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })(),
));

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
