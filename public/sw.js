// Apologetica Service Worker — Full offline support
const CACHE_NAME = 'apologetica-v5';

// Pages wait this long for the network before falling back to the cached copy
const NETWORK_TIMEOUT_MS = 1000;

// Core shell to precache on install (instant)
const PRECACHE_URLS = [
  '/',
  '/biblia/',
  '/favicon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/search-data.json',
];

// Install: precache core shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== 'google-fonts-cache').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The full offline download. Only the installed app asks for it (see Base.astro), on every
// load: the browser may stop a long download, so it resumes at the first missing bundle.
let cachingAll = null;
self.addEventListener('message', (event) => {
  if (event.data !== 'cache-all') return;
  if (!cachingAll) cachingAll = cacheAllOnce().catch(() => {}).finally(() => { cachingAll = null; });
  event.waitUntil(cachingAll);
});

// The reader always goes first: the download waits until nothing was requested for a while
const QUIET_MS = 1500;
let lastRequest = 0;
async function quiet() {
  for (let wait; (wait = lastRequest + QUIET_MS - Date.now()) > 0;) await new Promise((r) => setTimeout(r, wait));
}

// One request at a time. A bundle is {url: content} for a whole Bible book or section; its
// name has a content hash, and an empty marker under that name says it was unpacked already.
async function cacheAllOnce() {
  const res = await fetch('/sw-precache.json', { cache: 'no-cache' });
  if (!res.ok) return;
  const { assets, bundles } = await res.json();
  const cache = await caches.open(CACHE_NAME);

  for (const url of assets) {
    if (await cache.match(url)) continue;
    await quiet();
    await cache.add(url);
  }
  for (const url of bundles) {
    if (await cache.match(url)) continue;
    await quiet();
    const bundle = await fetch(url);
    if (!bundle.ok) continue;
    for (const [path, body] of Object.entries(await bundle.json())) {
      const type = path.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';
      await cache.put(path, new Response(body, { headers: { 'Content-Type': type } }));
    }
    await cache.put(url, new Response(''));
  }
  // Markers of bundles from older deploys
  for (const { url } of await cache.keys()) {
    const path = new URL(url).pathname;
    if (path.startsWith('/_offline/') && !bundles.includes(path)) await cache.delete(url);
  }
}

// Fetch strategies:
// - pages: network first, but give up after NETWORK_TIMEOUT_MS and serve the cached copy,
//   so a good signal still shows the latest deploy and a weak one doesn't stall every tap
// - /_astro/*: cache first (filenames are content-hashed, a cached file never goes stale)
// - everything else: cached copy right away, refreshed in the background
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  // Google Fonts: cache-first
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, 'google-fonts-cache'));
    return;
  }

  // Only handle same-origin
  if (url.origin !== self.location.origin) return;

  // The API never goes through the cache, in either direction
  if (url.pathname.startsWith('/api/')) return;

  lastRequest = Date.now();

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithTimeout(request));
  } else if (url.pathname.startsWith('/_astro/')) {
    event.respondWith(cacheFirst(request, CACHE_NAME));
  } else {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});

async function networkFirstWithTimeout(request) {
  const cache = await caches.open(CACHE_NAME);
  // Pages are stored as "/teme/"; links may say "/teme" or "/teme/?x"
  const key = new URL(request.url).pathname.replace(/(index\.html|\/)?$/, '/');
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(key, response.clone());
    return response;
  });
  const cached = await cache.match(key);
  if (!cached) {
    // Nothing to fall back to: wait for the network however long it takes
    try { return await network; } catch { return (await caches.match('/')) || Response.error(); }
  }
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  // On timeout the network request keeps going and still refreshes the cache
  return Promise.race([network.catch(() => cached), timeout]);
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  if (cached) {
    event.waitUntil(network.catch(() => {}));
    return cached;
  }
  return network;
}

// Simple cache-first for fonts
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}
