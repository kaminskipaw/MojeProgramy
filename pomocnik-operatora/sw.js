'use strict';

const PREFIX = 'pomocnik-operatora-v';
const CACHE = PREFIX + '2';
const ASSETS = ['index.html', 'style.css', 'calculations.js', 'app.js', 'logo.svg'];
const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope).href;
const urls = new Set(ASSETS.map(asset => new URL(asset, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...urls])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const home = url.origin === scope.origin && (url.pathname === scope.pathname || url.pathname === new URL(index).pathname);
  if (event.request.mode === 'navigate' && home) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(index)));
  } else if (urls.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.href)) ?? fetch(event.request)));
  }
});
