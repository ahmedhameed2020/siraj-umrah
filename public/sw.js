// Service worker for the Siraj Al-Haramain site.
// Pages are never cached: they carry live seat counts and, after login, personal data.
// Only build assets, icons and photos are kept, plus one offline notice.
// The one exception is the pilgrim's own wallet (/portal and the documents and receipts behind it), which the
// pilgrim asked to keep on their phone for the road: it is always fetched fresh when online, saved, and shown
// from the saved copy only when there is no connection. Signing out, or a session that has ended, removes it.
const VERSION = 'v3'
const WALLET = 'wallet-v1'
const isWallet = (url) => url.pathname === '/portal' || url.pathname.startsWith('/portal/documents/') || url.pathname.startsWith('/portal/receipts/')
const CACHE = `siraj-static-${VERSION}`
const OFFLINE_URL = '/offline'
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/media/emblem.jpg']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('siraj-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isStaticAsset = (url) =>
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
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
