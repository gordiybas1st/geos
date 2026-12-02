/* ГЕОС service worker: всё сохраняется при первом открытии, дальше работает офлайн */
var CACHE = 'geos-v4-6f1f033a';
var FILES = [
  "./",
  "./app.js",
  "./apple-touch-icon.png",
  "./fonts/pt-mono-cyrillic-400-normal.woff2",
  "./fonts/pt-mono-latin-400-normal.woff2",
  "./fonts/pt-serif-cyrillic-400-italic.woff2",
  "./fonts/pt-serif-cyrillic-400-normal.woff2",
  "./fonts/pt-serif-cyrillic-700-normal.woff2",
  "./fonts/pt-serif-latin-400-italic.woff2",
  "./fonts/pt-serif-latin-400-normal.woff2",
  "./fonts/pt-serif-latin-700-normal.woff2",
  "./goose.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./route/route-17a.json"
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (r) {
    return r || fetch(e.request).catch(function () {
      if (e.request.mode === 'navigate') return caches.match('./index.html');
    });
  }));
});
