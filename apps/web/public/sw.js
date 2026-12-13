/* Service Worker liviano: guarda la última rutina del socio para verla con poca señal. */
const CACHE = 'gt-routines-v1';
const ROUTINES_PATH = '/api/me/routines';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('gt-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname !== ROUTINES_PATH) return;
  event.respondWith(networkFirst(request));
});

/** Con conexión usa la respuesta del servidor y la guarda; sin conexión devuelve la última guardada. */
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(ROUTINES_PATH, response.clone());
    return response;
  } catch {
    return (await cache.match(ROUTINES_PATH)) ?? Response.error();
  }
}

/** Al cerrar sesión la app pide borrar lo guardado, para que no lo vea otro socio del mismo dispositivo. */
self.addEventListener('message', (event) => {
  if (event.data === 'clear-cache') event.waitUntil(caches.delete(CACHE));
});

/** Muestra el aviso que envía el servidor (Web Push). */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const timestamp = Date.parse(data.timestamp);
  event.waitUntil(
    self.registration.showNotification(data.title || 'GYM TONIC', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.type || 'gym-tonic',
      data: { url: data.url || '/' },
      ...(Number.isNaN(timestamp) ? {} : { timestamp }),
    }),
  );
});

/** Al tocar el aviso, enfoca la app si ya está abierta o abre la pantalla indicada. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === target.origin);
      if (open) {
        return open.focus().then((client) => client.navigate(target.href));
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
