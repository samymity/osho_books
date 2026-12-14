/* Service worker: keeps the app working offline.
   Bump VERSION when you change the app's HTML, CSS or JS. */
var VERSION = 'v10';
var SHELL_CACHE = 'osho-shell-' + VERSION;
var PDF_CACHE = 'osho-pdfs';
var SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'manifest.webmanifest',
  'data/books.json',
  'data/teachings.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL_CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('osho-shell-') === 0 && k !== SHELL_CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Books saved for offline are served from the PDF cache; everything else from the network.
  if (url.pathname.toLowerCase().endsWith('.pdf')) {
    e.respondWith(caches.open(PDF_CACHE).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); });
    }));
    return;
  }

  // Data files: network first so new books appear, cache as fallback.
  if (url.pathname.indexOf('/data/') >= 0) {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(SHELL_CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
    return;
  }

  // App shell: cache first, then network.
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    return hit || fetch(req).catch(function () {
      if (req.mode === 'navigate') return caches.match('index.html');
    });
  }));
});
