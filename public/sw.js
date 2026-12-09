// Service worker for the Siraj Al-Haramain site.
// Pages are never cached: they carry live seat counts and, after login, personal data.
// Only build assets, icons and photos are kept, plus one offline notice.
// The one exception is the pilgrim's own wallet (/portal and the documents and receipts behind it), which the
// pilgrim asked to keep on their phone for the road: it is always fetched fresh when online, saved, and shown
// from the saved copy only when there is no connection. Signing out, or a session that has ended, removes it.
// The pilgrim guide (/guide, رفيق العمرة, the adhkar) is kept the same way, because the network at the Haram
// is often too crowded to load anything: the first visit saves all three pages and the files they need.
const VERSION = 'v4'
const WALLET = 'wallet-v1'
const GUIDE = 'guide-v1'
const GUIDE_PAGES = ['/guide', '/guide/umrah', '/guide/duas']
const isWallet = (url) => url.pathname === '/portal' || url.pathname.startsWith('/portal/documents/') || url.pathname.startsWith('/portal/receipts/') || url.pathname === '/api/my-trip'
const isGuide = (url) => GUIDE_PAGES.includes(url.pathname)

/** Saves a guide page and every build file it loads, so it opens offline even if it was never opened before. */
async function keepGuidePage(path, response) {
  const cache = await caches.open(GUIDE)
  await cache.put(path, response.clone())
  const html = await response.text()
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || [])]
  const statics = await caches.open(CACHE)
  await Promise.all(files.map((f) => statics.match(f).then((hit) => hit || fetch(f).then((r) => r.ok && statics.put(f, r)).catch(() => {}))))
}
let keptAt = 0
async function keepWholeGuide() {
  if (Date.now() - keptAt < 6 * 3600_000) return
  keptAt = Date.now()
  await Promise.all(GUIDE_PAGES.map((path) => fetch(path, { credentials: 'same-origin' }).then((r) => r.ok && keepGuidePage(path, r)).catch(() => {})))
}
const CACHE = `siraj-static-${VERSION}`
const OFFLINE_URL = '/offline'
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/media/emblem.jpg']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith('siraj-') && k !== CACHE) || (k.startsWith('guide-') && k !== GUIDE)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isStaticAsset = (url) =>
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
  url.pathname.startsWith('/fonts/') ||
  (url.pathname.startsWith('/media/') && /\.(jpg|png|webp)$/.test(url.pathname))

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Only plain page and file loads: not a download (?download=1) or the app's own data requests (RSC).
  if (isWallet(url) && !url.search && !request.headers.get('RSC')) {
    event.respondWith(
      fetch(request).then((response) => {
        // Sent to the sign-in page: the session is over, so the saved wallet goes too.
        if (response.redirected && new URL(response.url).pathname === '/login') { caches.delete(WALLET); return response }
        if (response.ok) { const copy = response.clone(); caches.open(WALLET).then((cache) => cache.put(url.pathname, copy)) }
        return response
      }).catch(() => caches.open(WALLET).then((cache) => cache.match(url.pathname)).then((hit) => hit || (request.mode === 'navigate' ? caches.match(OFFLINE_URL) : Response.error()))),
    )
    return
  }
  if (isGuide(url) && request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) event.waitUntil(keepGuidePage(url.pathname, response.clone()).then(keepWholeGuide))
        return response
      }).catch(() => caches.open(GUIDE).then((cache) => cache.match(url.pathname)).then((hit) => hit || caches.match(OFFLINE_URL))),
    )
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)))
    return
  }
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)) }
        return response
      })),
    )
  }
})

// Reminders sent by the campaign's staff (night before the trip, before the miqat). Tapping one opens its page.
self.addEventListener('push', (event) => {
  let msg = {}
  try { msg = event.data ? event.data.json() : {} } catch { msg = { body: event.data && event.data.text() } }
  const title = msg.title || 'حملة سراج الحرمين'
  event.waitUntil(self.registration.showNotification(title, {
    body: msg.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    data: { url: typeof msg.url === 'string' && msg.url.startsWith('/') ? msg.url : '/portal' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data && event.notification.data.url || '/portal', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin))
    if (open) return open.focus().then((c) => c.navigate(url))
    return self.clients.openWindow(url)
  }))
})
