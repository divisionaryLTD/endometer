// Shows notifications, even when Endometer is closed. It does nothing else: no caching, no offline copy.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let n = {}
  try { n = e.data.json() } catch { /* still show something: Safari turns notifications off if a push shows nothing */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Endometer', { body: n.body || '', tag: n.id, icon: '/icon-192.png', data: { url: n.url || '/' } }))
})

// Clicking one opens the right page, in the window that's already open if there is one.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin)
  const path = url.origin === self.location.origin ? url.pathname + url.search : '/'
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!open) return self.clients.openWindow(path)
    open.postMessage({ type: 'open', path })
    return open.focus()
  })())
})
