const version = 'moj-pomocnik-v18-legacy';
const shell = ['./', './index.html', './style.css?v=18', './app.js?v=18', './core.js', './account.js?v=18', './account-config.js?v=18', './vendor/supabase.js', './steps.js', './weather.js', './sportscore.js', './nba-map.js', './data/nba-map.json', './icons/nba-map.svg',
  './data/hasla-start.json', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/court.webp'];
const json = ['./data/teams.json', './data/nba.json', './data/plk.json'];
const assets = new Set(shell.map(path => new URL(path, self.location).pathname));
const datasets = new Set(json.map(path => new URL(path, self.location).pathname));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...shell, ...json].map(path => new Request(path, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('moj-pomocnik-') && key !== version)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

function validData(path, data) {
  if (path.endsWith('/teams.json')) return Array.isArray(data) && data.length &&
    data.every(team => team?.id && team.name && Array.isArray(team.links));
  return data && Array.isArray(data.games) && data.name && data.source;
}

async function networkData(request, path) {
  const cache = await caches.open(version);
  try {
    const response = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(3500) });
    if (response.ok && validData(path, await response.clone().json())) {
      const previous = await cache.match(request);
      if (previous && !path.endsWith('/teams.json')) {
        const [oldData, newData] = await Promise.all([previous.clone().json(), response.clone().json()]);
        if (oldData.updatedAt && (!newData.updatedAt || oldData.updatedAt > newData.updatedAt)) return previous;
      }
      await cache.put(request, response.clone());
      return response;
    }
  } catch {}
  return await cache.match(request) ?? Response.error();
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (datasets.has(url.pathname)) {
    event.respondWith(networkData(event.request, url.pathname));
  } else if (event.request.mode === 'navigate' && assets.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      try {
        const response = await fetch(event.request, { cache: 'no-cache', signal: AbortSignal.timeout(3500) });
        if (response.ok) return response;
      } catch {}
      return await cache.match('./index.html') ?? Response.error();
    })());
  } else if (assets.has(url.pathname)) {
    event.respondWith(caches.open(version).then(cache => cache.match(event.request))
      .then(response => response ?? fetch(event.request)));
  }
});
