const CACHE_NAME = 'medikib-pwa-v17';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable.svg', './assets/maskable-512.png', './assets/apple-touch-icon.png', './assets/logo-banten.png', './favicon.ico'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Alamat server selalu diambil terbaru agar perubahan config.js langsung berlaku.
  if (url.pathname.endsWith('/config.js')) {
    event.respondWith(fetch(request, { cache: 'no-store' }).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put('./config.js', copy));
      return response;
    }).catch(() => caches.match('./config.js')));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
      return response;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
});

// Klik notifikasi laporan: buka / fokuskan MEDIKIB.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(self.registration.scope);
  }));
});

// Web Push dari server MEDIKIB: tampilkan notifikasi laporan walau aplikasi ditutup.
self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { d = { title: 'MEDIKIB', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(String(d.title || 'MEDIKIB'), {
    body: String(d.body || ''), tag: String(d.tag || 'medikib'), renotify: true,
    icon: './assets/icon-192.png', badge: './assets/icon-192.png', data: { page: d.page || '' }
  }));
});
