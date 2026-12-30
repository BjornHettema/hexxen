function isSafePath(u) {
  return typeof u === 'string' && u.startsWith('/') && !u.startsWith('//');
}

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
          url: isSafePath(parsed.url) ? parsed.url : '/',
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
    event.notification.data && isSafePath(event.notification.data.url)
      ? event.notification.data.url
      : '/';
  const fullUrl = new URL(targetUrl, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if (client.url !== fullUrl && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).catch(() => client).then((nav) => (nav || client).focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    }),
  );
});

self.addEventListener('activate', (event) => {
  if (typeof caches === 'undefined') return;
  event.waitUntil(
    caches
      .keys()
      .then(async (keys) => {
        const legacy = keys.filter((k) => k.startsWith('workbox-precache-v2'));
        if (legacy.length === 0) return;
        await Promise.all(legacy.map((k) => caches.delete(k)));
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        await Promise.all(
          windowClients.map((client) => {
            if (client.url.startsWith(self.location.origin) && typeof client.navigate === 'function') {
              return client.navigate(client.url).catch(() => undefined);
            }
            return undefined;
          }),
        );
      })
      .catch(() => undefined),
  );
});

