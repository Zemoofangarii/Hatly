// Hatly service worker: Web Push + notification click routing. (No offline caching on purpose: live order data must never be stale.)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { d = { title: 'Hatly', body: event.data && event.data.text() }; }
  const urgent = d.urgency && d.urgency !== 'normal';
  event.waitUntil(self.registration.showNotification(d.title || 'Hatly', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icon.svg', badge: '/icon.svg',
    requireInteraction: urgent, vibrate: urgent ? [200, 100, 200] : undefined, data: d.data || {},
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || (data.orderId ? `/go/order/${data.orderId}` : '/');
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
