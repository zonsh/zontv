// ZonTV's service worker: notifications only (the ZonTV server's "new episode", push.ts). It
// keeps nothing and answers no request, so the app is always the one on the server.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'ZonTV', body: event.data ? event.data.text() : '' }
  }
  const origin = self.location.origin
  event.waitUntil(
    self.registration.showNotification(data.title || 'ZonTV', {
      body: data.body || '',
      icon: `${origin}/icon-192.png`,
      badge: `${origin}/icon-192.png`,
      image: data.image ? new URL(data.image, origin).href : undefined,
      tag: data.tag,
      renotify: !!data.tag,
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.location.origin))
      if (open) return open.focus().then((w) => (w && 'navigate' in w ? w.navigate(url) : undefined))
      return self.clients.openWindow(url)
    }),
  )
})
