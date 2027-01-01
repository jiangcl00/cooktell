// Minimal offline shell: the app opens without network; data always comes live from the server.
const CACHE = 'cooktell-shell-v1';
// a server may say that its answer depends on who asks; these files are the same for everyone
const ANY = { ignoreVary: true };

// The first visit loads the app before this runs, so what it needs to open again without network is fetched here:
// the page, and the script and style it names, and the fonts in the style.
async function keepShell() {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'no-cache' });
  if (!page.ok) return;
  await cache.put('./', page.clone());
  const named = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
  const files = named(await page.text(), /(?:src|href)="(\.\/[^"]+)"/g);
  await Promise.all(
    files.map(async (f) => {
      const res = await fetch(f);
      if (!res.ok) return;
      await cache.put(f, res.clone());
      if (!f.endsWith('.css')) return;
      const fonts = named(await res.text(), /url\(["']?([^"')]+\.woff2)["']?\)/g).map((u) => new URL(u, new URL(f, self.location.href)).href);
      await cache.addAll([...new Set(fonts)]);
    }),
  );
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(keepShell().catch(() => undefined)); // it still works online
});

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
        .catch(() => caches.match(req, ANY).then((r) => r || caches.match('./', ANY))),
    );
    return;
  }

  // hashed assets: cache first, refresh in background
  event.respondWith(
    caches.match(req, ANY).then((hit) => {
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
