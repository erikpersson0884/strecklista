self.addEventListener('push', event => {
    if (!event.data) return;
    let payload;
    try {
        payload = event.data.json();
    } catch (error) {
        console.error('Invalid push notification payload', error);
        return;
    }
    if (!payload || typeof payload !== 'object' ||
        typeof payload.title !== 'string' || typeof payload.body !== 'string') {
        console.error('Invalid push notification payload');
        return;
    }
    const tag = payload.groupId != null && payload.transactionId != null
        ? `transaction-${payload.groupId}-${payload.transactionId}`
        : undefined;
    event.waitUntil(self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192x192.png',
        tag,
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil((async () => {
        const url = new URL('/transactions', self.location.origin).href;
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const client = windows.find(windowClient => new URL(windowClient.url).origin === self.location.origin);
        if (client) {
            await client.navigate(url);
            await client.focus();
        } else {
            await self.clients.openWindow(url);
        }
    })());
});
