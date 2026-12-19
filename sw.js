// Offline support: the app shell and every built asset are cached at install time,
// then served cache-first and refreshed in the background.
// The ledger itself lives in IndexedDB and never passes through this worker.
const CACHE = 'kitty-shell-v2';

async function precache() {
  const cache = await caches.open(CACHE);
  const res = await fetch('./index.html', { cache: 'reload' });
  const html = await res.clone().text();
  await cache.put('./index.html', res.clone());
  await cache.put('./', res);
  // Pick up hashed JS/CSS/font files referenced by the built page.
  const assets = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => './' + m[1]);
  // Fonts are referenced from the CSS, so read each stylesheet for its url(...) entries too.
  const fonts = [];
  for (const css of assets.filter((a) => a.endsWith('.css'))) {
    const text = await (await fetch(css)).text();
    for (const m of text.matchAll(/url\(["']?\.?\/?([^"')]+\.woff2?)["']?\)/g)) fonts.push('./assets/' + m[1].replace(/^assets\//, ''));
  }
  await cache.addAll([...new Set([...assets, ...fonts, './manifest.webmanifest', './icon-192.png', './icon-512.png'])]);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = req.mode === 'navigate' ? './index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate', ignoreVary: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
