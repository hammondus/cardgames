// Service worker: the whole game, cached at install, so it plays offline.
//
// Every file comes from the cache first. The network is used only for a file
// the cache doesn't hold. A release therefore reaches the player only when
// this script changes: the browser then installs it as a new worker, which
// caches the new files under a new name, and activation deletes the old cache.
//
// `make release` runs tools/stamp.go, which rewrites the two lines below:
// VERSION becomes a hash of the site's files, and FILES lists them. Any edit to
// any file changes the hash, so no release can ship without a new worker. See
// "Offline play" in DESIGN-DECISIONS.md.
//
// In the repository, VERSION is 'dev'. A dev worker caches nothing and doesn't
// answer requests, so `make run` always serves the files as they are on disk.

const VERSION = 'dev';
const FILES = [];

const CACHE = `cardgames-${VERSION}`;
const DEV = VERSION === 'dev';

self.addEventListener('install', (e) => {
  // `cache: 'no-cache'` makes each fetch revalidate with the server, so the
  // new cache can't take a stale copy from the browser's HTTP cache.
  const requests = FILES.map((f) => new Request(f, { cache: 'no-cache' }));
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(requests))
      .then(() => self.skipWaiting()),
  );
});

// Taking over at once is safe: the page loads every module at startup, so an
// open page never asks for a file after the old cache is gone. The page shows
// a Reload banner when this happens. See js/offline.js.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

if (!DEV) {
  self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
    // There is one page, so every navigation gets it. It is cached as './'
    // (see tools/stamp.go).
    const key = req.mode === 'navigate' ? './' : req;
    e.respondWith(
      caches.open(CACHE).then(async (c) => (await c.match(key)) ?? fetch(req)),
    );
  });
}
