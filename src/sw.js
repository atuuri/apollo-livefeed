// Service worker: the app shell only (docs/web-app-spec.md, "Delivery":
// "Offline"). Events are never cached: /api/* always goes to the network
// and stays in the page's memory. Built by vite.config.ts, which fills in
// the version and the list of shell files.
const VERSION = '__VERSION__';
const SHELL = __SHELL__;
const CACHE = 'apollo-live-feed-shell-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('apollo-live-feed-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(fallbackKey || request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(fallbackKey || request);
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Events are never stored on the device.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_data/')) return;
  if (req.mode === 'navigate') {
    // Only the live page is part of the shell; other pages go to the network.
    if (url.pathname === '/' || url.pathname === '/index.html') event.respondWith(networkFirst(req, '/'));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (SHELL.includes(url.pathname) || url.pathname === '/meta/run.json') event.respondWith(networkFirst(req, url.pathname));
});
