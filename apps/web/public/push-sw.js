self.addEventListener('push', (event) => {
  let payload = { title: 'Hexxen', body: '', tag: 'hexxen', url: '/' };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Hexxen',
          body: typeof parsed.body === 'string' ? parsed.body : '',
          tag: typeof parsed.tag === 'string' && parsed.tag ? parsed.tag : 'hexxen',
          url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : '/',
        };
      }
    } catch {
      payload.body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration
      .getNotifications({ tag: payload.tag })
      .then((existing) => {
        for (const n of existing) n.close();
      })
      .catch(() => undefined)
      .then(() =>
        self.registration.showNotification(payload.title, {
          body: payload.body,
          tag: payload.tag,
          renotify: true,
          silent: false,
          vibrate: [200, 100, 240],
          timestamp: Date.now(),
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: { url: payload.url },
        }),
      ),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === 'string' && event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    }),
  );
});
