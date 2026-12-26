/**
 * LostLink Firebase Cloud Messaging (FCM) Web Push Service Worker.
 * Runtime configuration is supplied dynamically via postMessage from the app client
 * so zero Firebase keys or project IDs are hardcoded in static assets.
 */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'LostLink', body: event.data.text() } };
  }

  const title = payload.notification?.title || 'LostLink update';
  const options = {
    body: payload.notification?.body || 'You have a new notification.',
    data: {
      actionUrl: payload.data?.actionUrl || '/dashboard',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.actionUrl || '/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
