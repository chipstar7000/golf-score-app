/**
 * GREEN CARD — Offline-first Service Worker
 * ゴルフ場など電波の弱い・圏外環境でも即座に起動＆動作するようキャッシュ管理します。
 */
const CACHE_NAME = 'greencard-pwa-v3';
const APP_SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/courses.js',
  './js/storage.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : null))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Cache-first with background refresh (Stale-While-Revalidate)
// 電波が不安定なコース上でも待ち時間ゼロで画面を表示し、オンライン時は静かに最新版へ更新
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      return networkFetch.then((res) => res || caches.match('./index.html'));
    })
  );
});
