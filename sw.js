// Other Game Shelf titles share this origin. Limit reads and cleanup to our own scope.
const base = self.registration.scope
const prefix = 'inventors-workshop:' + base + ':'
const name = prefix + 'c6fe63005b760d'
const page = new URL('index.html', base).href
const files = ["manifest.webmanifest","icon-192.png","icon-512.png","icon-maskable-512.png","apple-touch-icon.png","shelf-cover.webp"].map(path => new URL(path, base).href)

async function download() {
  const response = await fetch(page, { cache: 'no-cache', redirect: 'error' })
  if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('text/html')) {
    throw Error('Workshop unavailable')
  }
  // Keep the last playable copy through a partial download or a captive portal.
  const body = await response.clone().text()
  if (
    !body.includes('<meta name="game-id" content="inventors-workshop">') ||
    !body.trimEnd().endsWith('<!-- ready:inventors-workshop -->')
  )
    throw Error('Incomplete workshop')
  return response
}

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name)
      const game = await download()
      await cache.addAll(files.map(url => new Request(url, { cache: 'reload', redirect: 'error' })))
      await cache.put(page, game)
      await self.skipWaiting()
    })()
  )
})
self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== name) await caches.delete(key)
      }
      await self.clients.claim()
    })()
  )
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  url.search = url.hash = ''
  if (files.includes(url.href)) {
    event.respondWith(caches.open(name).then(async cache => (await cache.match(url.href)) || fetch(req)))
    return
  }
  // The shelf uses a different ?play= timestamp on every visit. Store just one game document.
  if (req.mode !== 'navigate' || (url.href !== base && url.href !== page)) return
  const cache = caches.open(name)
  const network = download().catch(() => null)
  event.waitUntil(
    network
      .then(async response => {
        if (response) {
          const copy = response.clone()
          await (await cache).put(page, copy)
        }
      })
      .catch(() => {})
  )
  event.respondWith(
    (async () => {
      const latest = await Promise.race([
        network,
        new Promise(resolve => setTimeout(() => resolve(null), 4000)),
      ])
      if (latest) return latest
      return (await (await cache).match(page)) || (await network) || Response.error()
    })()
  )
})
