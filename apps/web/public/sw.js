// Minimal offline shell: the app opens without network; data always comes live from the server.
const CACHE = 'cooktell-shell-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache API / auth traffic
  if (url.pathname.endsWith('.mp4')) return; // large, seldom watched, and asked for in pieces
  if (req.cache === 'no-store') return; // the check for a new version must reach the server

  if (req.mode === 'navigate') {
    // network first and past the browser's own cache, so a new deploy shows up immediately
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./'))),
    );
    return;
  }

  // hashed assets: cache first, refresh in background
  event.respondWith(
    caches.match(req).then((hit) => {
      // the parts that read receipts are large and never change under the same name
      if (hit && /\/ocr\/|\.wasm$|ocr\.worker/.test(url.pathname)) return hit;
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
