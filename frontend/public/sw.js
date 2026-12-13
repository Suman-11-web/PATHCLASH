/* PathClash Service Worker — Safe Cache Versioning & Offline App Shell */
const CACHE_VERSION = 'pathclash-v5.0.0';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const PUZZLE_CACHE = `${CACHE_VERSION}-puzzles`;
const MAX_ASSET_CACHE_ENTRIES = 60;

const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const excess = keys.slice(0, keys.length - maxEntries);
      await Promise.all(excess.map((key) => cache.delete(key)));
    }
  } catch {
    // Ignore quota or storage errors during background pruning
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)).catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !key.startsWith(CACHE_VERSION))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // NEVER cache authenticated requests, tokens, private accounts, matches, or tournaments
  if (request.headers.get('Authorization')) return;
  if (
    url.pathname.startsWith('/api/auth/') ||
    url.pathname.startsWith('/api/games/') ||
    url.pathname.startsWith('/api/matchmaking/') ||
    url.pathname.startsWith('/api/tournaments/') ||
    url.pathname.startsWith('/api/admin/') ||
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/robots.txt'
  ) {
    return;
  }

  // Public puzzles catalog: network-first with cache fallback for offline solving
  if (url.pathname === '/api/puzzles/' || url.pathname === '/api/puzzles/daily/') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(PUZZLE_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Only cache same-origin app shell & static assets
  if (url.origin !== self.location.origin) return;

  // SPA navigation requests: network-first, fall back to cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', clone));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // Static JS/CSS/fonts/images: stale-while-revalidate with bounded cache size
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(ASSET_CACHE).then((cache) =>
              cache.put(request, clone).then(() => trimCache(ASSET_CACHE, MAX_ASSET_CACHE_ENTRIES))
            );
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
