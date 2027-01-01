/**
 * Service Worker — Standar gas-pwa-github + gas-scale-turbo2
 * Cache aset statis saja (cache-first + segarkan di latar).
 * ATURAN WAJIB: Respons API Google Apps Script TIDAK PERNAH di-cache SW.
 */
var CACHE_NAME = 'kwarran-majasari-v1.0.2';
var ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './css/style.css?v=1.0.2',
  './js/config.js?v=1.0.2',
  './js/ikon.js?v=1.0.2',
  './js/core.js?v=1.0.2',
  './js/pages-public.js?v=1.0.2',
  './js/pages-admin.js?vv=1.0.2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(ASSETS);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = req.url;
  // Permintaan ke Google Apps Script / Google APIs tidak boleh di-cache SW
  if (url.indexOf('script.google.com') !== -1 || url.indexOf('googleusercontent.com') !== -1 || url.indexOf('oauth2.googleapis.com') !== -1) {
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function (cached) {
      var net = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, clone); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || net;
    })
  );
});
