// Cache only the app shell and its own immutable assets. API requests always go to the server.
const name = 'agri360-shell-v1'
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(name)
      const page = await fetch('/', { cache: 'reload' })
      if (!page.ok || page.redirected) return
      const html = await page.clone().text()
      if (!html.includes('Agri360')) return
      const assets = [
        ...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1])),
      ]
      await cache.addAll(assets)
      await cache.put('/', page)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (u.origin !== location.origin || e.request.method !== 'GET') return
  if (e.request.mode === 'navigate' && u.pathname === '/') {
    e.respondWith(
      (async () => {
        const c = await caches.open(name)
        try {
          const r = await fetch(e.request)
          if (r.ok && !r.redirected && r.headers.get('content-type')?.includes('text/html'))
            await c.put('/', r.clone())
          return r
        } catch {
          return (await c.match('/')) || Response.error()
        }
      })(),
    )
  } else if (u.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      (async () => {
        const c = await caches.open(name),
          hit = await c.match(e.request)
        if (hit) return hit
        const r = await fetch(e.request)
        if (r.ok && !r.redirected) await c.put(e.request, r.clone())
        return r
      })(),
    )
  }
})
