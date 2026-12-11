// Hampakers PWA — caches the page shell so it opens fast; data always comes live from Supabase.
const CACHE = 'hampakers-v3';
const SHELL = ['./', 'index.html', 'admin.html', 'css/style.css', 'css/admin.css', 'js/config.js', 'js/api.js', 'js/app.js', 'js/admin.js',
  'assets/badge.png', 'assets/logo.png', 'assets/icon-192.png', 'assets/favicon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase & CDNs go straight to network
  // network first, fall back to cache when offline
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
