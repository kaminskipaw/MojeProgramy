'use strict';

const PREFIX = 'pomocnik-operatora-v';
const CACHE = PREFIX + '14';
const ASSETS = ['index.html', 'style.css?v=13', 'calculations.js?v=9', 'app.js?v=13', 'logo.svg?v=3'];
const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope).href;
const urls = new Set(ASSETS.map(asset => new URL(asset, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function navigate(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) return response;
  } catch {
    // Serve the installed version when the network is unavailable.
  }
  const cache = await caches.open(CACHE);
  return (await cache.match(index)) ?? Response.error();
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const home = url.origin === scope.origin && [
    scope.pathname,
    new URL(index).pathname,
    new URL('%69ndex.html', scope).pathname
  ].includes(url.pathname);
  if (event.request.mode === 'navigate' && home) {
    event.respondWith(navigate(event.request));
  } else if (urls.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.href)) ?? fetch(event.request)));
  }
});
