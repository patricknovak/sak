// SAK Superleague service worker: shows push notifications and opens the right page when tapped.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'SAK Superleague';
  // the number on the installed app's icon: the unread alerts, counted by the push function (where the phone has
  // the Badging API: a Home Screen web app on an iPhone, an installed one on a computer)
  if (typeof d.badge === 'number' && self.navigator && self.navigator.setAppBadge) {
    e.waitUntil((d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    requireInteraction: !!d.urgent,
    vibrate: d.urgent ? [200, 100, 200, 100, 400] : [120],
    // up to two buttons under the alert (the push function names them): each opens its own page
    actions: Array.isArray(d.actions) ? d.actions.slice(0, 2).map((a) => ({ action: String(a.action), title: String(a.title) })) : [],
    data: { url: d.url || './', actions: Array.isArray(d.actions) ? d.actions : [] },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const picked = e.action && (data.actions || []).find((a) => String(a.action) === e.action);
  const url = (picked && picked.url) || data.url || './';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); w.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});
