/* Avisos del navegador: se importa desde el service worker generado por Workbox. */
self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data.text() }
  }
  if (!payload || typeof payload !== 'object') payload = { body: String(payload ?? '') }
  const title = typeof payload.title === 'string' ? payload.title : 'Captación'
  const body = typeof payload.body === 'string' ? payload.body : ''
  const url = typeof payload.url === 'string' ? payload.url : '/panel'
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: '/logo-rb-192.webp', badge: '/logo-rb-96.webp', data: { url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.url || '/panel', self.location.origin).href
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find((client) => new URL(client.url).origin === new URL(url).origin)
    if (existing) {
      try {
        const navigated = await existing.navigate(url)
        await (navigated || existing).focus()
        return
      } catch {
        try {
          await existing.focus()
          return
        } catch { /* Si la ventana ya se cerró, abrir otra. */ }
      }
    }
    await self.clients.openWindow(url)
  })())
})
