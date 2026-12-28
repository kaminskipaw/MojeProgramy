// Only retires the old application's offline cache. Does not touch localStorage,
// the other applications, or any data in Supabase.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('moj-pomocnik-')).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate' && url.origin === self.location.origin &&
      (url.pathname === '/moj-pomocnik/' || url.pathname === '/moj-pomocnik/index.html')) {
    event.respondWith(Response.redirect('https://pomocnik.kaminskipawel.pl/', 302));
  }
});
