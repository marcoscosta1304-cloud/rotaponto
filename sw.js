const CACHE_NAME = 'rotaponto-v2-cache-v8';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/crypto.js',
  './js/mercosul.js',
  './js/gps.js',
  './js/biometrics.js',
  './js/antt.js',
  './js/cloud-config.js',
  './js/cloud.js',
  './js/store.js',
  './js/export-csv.js',
  './js/export-pdf.js',
  './js/app.js',
  './assets/mahnic-logo.png',
  './assets/mahnic-wide.png',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Network-first para assets do próprio app: sempre traz atualizações na hora quando online,
  // e usa cache offline automaticamente quando sem sinal na estrada.
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
