self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  const requested = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (requested.origin !== scope.origin || !requested.pathname.startsWith(scope.pathname)) return;
  const destination = new URL('../moj-pomocnik/', scope);
  destination.search = requested.search;
  event.respondWith(Response.redirect(destination.href, 302));
});
