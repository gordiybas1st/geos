/* ГЕОС service worker: всё сохраняется при первом открытии, дальше работает офлайн */
var CACHE = 'geos-field-guide-v35';
var FILES = [
  "./index.html",
  "./app.js",
  "./field-guide.css",
  "./apple-touch-icon.png",
  "./assets/nunito-sans-cyrillic-400-normal-DUb-KqT8.woff2",
  "./assets/nunito-sans-cyrillic-700-normal-BJ2iHHyS.woff2",
  "./assets/nunito-sans-latin-400-normal-AkRraKH2.woff2",
  "./assets/nunito-sans-latin-700-normal-CICRJDmU.woff2",
  "./assets/oswald-cyrillic-600-normal-OIkAk3Qq.woff2",
  "./assets/oswald-latin-600-normal-plFmSr5g.woff2",
  "./goose.svg",
  "./goose-graduate.svg",
  "./goose-helmet.svg",
  "./assets/route-27-icons.png",
  "./assets/geos-professions.png",
  "./assets/geos-professions-v2.png",
  "./audio/27/intro.mp3",
  "./audio/27/1.mp3",
  "./audio/27/2.mp3",
  "./audio/27/3.mp3",
  "./audio/27/4.mp3",
  "./audio/27/5.mp3",
  "./audio/3/intro.mp3",
  "./audio/3/1.mp3",
  "./audio/3/2.mp3",
  "./audio/3/3.mp3",
  "./audio/3/4.mp3",
  "./audio/3/5.mp3",
  "./icon-192.png",
  "./icon-512.png",
  "./",
  "./manifest.webmanifest",
  "./route/catalog.json",
  "./route/route-17a.json",
  "./route/route-27.json",
  "./route/route-3.json",
  "./route/route-5.json"
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) {
      return k !== CACHE && /^geos-(?:v\d|field-guide-)/.test(k);
    }).map(function (k) { return caches.delete(k); }));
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
