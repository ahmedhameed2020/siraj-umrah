// Service worker for the Siraj Al-Haramain site.
// Pages are never cached: they carry live seat counts and, after login, personal data.
// Only build assets, icons and photos are kept, plus one offline notice and the campaign's phone (/api/contact).
// The one exception is the pilgrim's own app (ADR-010): /portal, its wallet, help, lost and trip screens, /api/my-trip,
// and the documents and receipts behind them, which the pilgrim needs on the road. They are always fetched fresh when
// online, saved, and shown from the saved copy only when there is no connection. Opening /portal also saves the other
// screens in the background, so they open offline even if never visited. Signing out, or a session that has ended,
// removes them all.
// The pilgrim guide (/guide, رفيق العمرة, the adhkar) is kept the same way, because the network at the Haram
// is often too crowded to load anything: the first visit saves all its pages and the files they need,
// and «جهّز دليلك قبل السفر» on /guide/learn does it on request and checks the result.
//
// «آخر تحديث» stamp: every saved page and JSON carries an `X-Saved-At` header (ISO time it was fetched). A page reads it
// with `(await caches.match(location.pathname))?.headers.get('x-saved-at')` (see src/lib/savedAt.ts); a fetch of
// /api/my-trip answered from the saved copy carries it on its own response.
//
// Languages (ADR-011): pages are the same URLs in Arabic, English and Urdu (the `lang` cookie picks). Saved pages must
// follow the chosen language, so (1) a POST to /lang empties the wallet and guide copies at once and lets the next
// visits save them again, and (2) every saved HTML page's <html lang> is compared with the language last seen; a
// different one (switched on another tab, or a booking's language applied at sign-in) also drops the other-language
// copies. Clearing is more robust than keying copies by language: the worker cannot read the cookie (no cookie API in
// Safari's worker), and a stale copy in the wrong language is worse than a page re-fetched on the next visit.
const VERSION = 'v9'
const WALLET = 'wallet-v2'
const GUIDE = 'guide-v2'
const CACHE = `siraj-static-${VERSION}`
const OFFLINE_URL = '/offline' // public/offline.html, served at /offline by Workers assets (html_handling auto-trailing-slash)
const CONTACT_URL = '/api/contact'
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/media/emblem.jpg']
const GUIDE_PAGES = ['/guide', '/guide/umrah', '/guide/duas', '/guide/learn']
const MANIFEST_URL = '/api/guide/manifest'
const GUIDE_COPY = '/__guide' // in GUIDE: which content version is saved, when, and its size
const PORTAL_PAGES = ['/portal', '/portal/wallet', '/portal/help', '/portal/lost', '/portal/trip']
const PORTAL_DATA = ['/api/my-trip']
const isWallet = (url) => PORTAL_PAGES.includes(url.pathname) || PORTAL_DATA.includes(url.pathname) ||
  url.pathname.startsWith('/portal/documents/') || url.pathname.startsWith('/portal/receipts/')
const isGuide = (url) => GUIDE_PAGES.includes(url.pathname)
const isLogin = (response) => response.redirected && new URL(response.url).pathname === '/login'
const LANG_KEY = '/__lang' // in CACHE: the language of the pages saved last, as plain text

/** The pilgrim chose another language: saved pages in the old one go, and the next visits save afresh. */
async function forgetLanguage() {
  await Promise.all([caches.delete(WALLET), caches.delete(GUIDE)])
  guideAt = 0; portalAt = 0
}

/** Notes the language of a saved page; a change drops the copies saved in the other language (except this page). */
async function checkLanguage(lang, keepCache, keepPath) {
  if (!/^(ar|en|ur)$/.test(lang)) return
  const statics = await caches.open(CACHE)
  const last = await statics.match(LANG_KEY).then((r) => (r ? r.text() : null))
  if (last === lang) return
  await statics.put(LANG_KEY, new Response(lang))
  if (!last) return
  for (const name of [WALLET, GUIDE]) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      const path = new URL(request.url).pathname
      if (!(name === keepCache && path === keepPath)) await cache.delete(request)
    }
  }
  guideAt = 0; portalAt = 0
}

/** A copy of the response that says when it was saved. */
async function stamped(response) {
  const headers = new Headers(response.headers)
  headers.set('X-Saved-At', new Date().toISOString())
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers })
}

/** Saves a page (stamped) and, for HTML, every build file it loads, so it opens offline even if never opened before. */
async function keepPage(cacheName, path, response) {
  const cache = await caches.open(cacheName)
  await cache.put(path, await stamped(response.clone()))
  if (!(response.headers.get('Content-Type') || '').includes('text/html')) return
  const html = await response.text()
  await checkLanguage((html.match(/<html[^>]*\blang="([a-z]{2})"/) || [])[1] || '', cacheName, path)
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])]
  const statics = await caches.open(CACHE)
  await Promise.all(files.map((f) => statics.match(f).then((hit) => hit || fetch(f).then((r) => r.ok && statics.put(f, r)).catch(() => {}))))
}

let guideAt = 0
async function keepWholeGuide() {
  if (Date.now() - guideAt < 6 * 3600_000) return
  guideAt = Date.now()
  await prepareGuide(() => {}).catch(() => { guideAt = 0 })
}

const build = (html) => [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])]

/** Reads the saved copy itself: every page, and every script, style and font those pages need. */
async function guideStatus() {
  const cache = await caches.open(GUIDE)
  const saved = await cache.match(GUIDE_COPY).then((r) => (r ? r.json() : null))
  if (!saved) return { version: null, at: null, missing: [], bytes: 0 }
  const missing = []
  for (const path of saved.pages) {
    const page = await cache.match(path)
    if (!page) { missing.push(path); continue }
    for (const f of build(await page.text())) if (!(await caches.match(f))) missing.push(f)
  }
  for (const f of saved.files) if (!(await caches.match(f))) missing.push(f)
  return { version: saved.version, at: saved.at, missing: [...new Set(missing)], bytes: saved.bytes }
}

/**
 * «جهّز دليلك قبل السفر» (ADR-014): fetches the manifest and everything it names, and notes the version only after
 * finding all of it in the cache. Pages the site no longer serves (withdrawn) are removed from the phone.
 */
async function prepareGuide(progress) {
  const manifest = await fetch(MANIFEST_URL, { credentials: 'same-origin', cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('manifest'); return r.json() })
  const cache = await caches.open(GUIDE), statics = await caches.open(CACHE)
  for (const path of GUIDE_PAGES) if (!manifest.pages.includes(path)) await cache.delete(path)
  const files = new Set(manifest.files)
  let bytes = 0, done = 0
  const total = () => manifest.pages.length + files.size
  for (const path of manifest.pages) {
    const r = await fetch(path, { credentials: 'same-origin' })
    if (r.status === 404 || r.status === 410) await cache.delete(path)
    if (!r.ok || r.redirected) throw new Error(path)
    const html = await r.clone().text()
    bytes += new Blob([html]).size
    build(html).forEach((f) => files.add(f))
    await cache.put(path, await stamped(r))
    await checkLanguage((html.match(/<html[^>]*\blang="([a-z]{2})"/) || [])[1] || '', GUIDE, path)
    progress({ done: ++done, total: total(), finished: false })
  }
  await Promise.all([...files].map(async (f) => {
    let hit = await caches.match(f)
    if (!hit) { const r = await fetch(f); if (!r.ok) throw new Error(f); await statics.put(f, r.clone()); hit = r }
    const { size } = await hit.clone().blob() // read first: `bytes += await` loses the files that finish meanwhile
    bytes += size
    progress({ done: ++done, total: total(), finished: false })
  }))
  await cache.put(GUIDE_COPY, new Response(JSON.stringify({ version: manifest.version, at: new Date().toISOString(), pages: manifest.pages, files: manifest.files, bytes }), { headers: { 'Content-Type': 'application/json' } }))
  return guideStatus()
}

let checkedAt = 0
/**
 * Back online: has the guide changed since it was saved? Then the old copy of the companion goes at once (something in it
 * may have been withdrawn) and a fresh one is fetched. A phone that stays offline cannot know, and the page says so.
 */
async function checkGuide(force) {
  if (!force && Date.now() - checkedAt < 15 * 60_000) return
  checkedAt = Date.now()
  const cache = await caches.open(GUIDE)
  const saved = await cache.match(GUIDE_COPY).then((r) => (r ? r.json() : null))
  if (!saved) return
  const now = await fetch(MANIFEST_URL, { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  if (!now) { checkedAt = 0; return }
  if (now.version === saved.version) return
  await Promise.all([cache.delete('/guide/learn'), cache.delete(GUIDE_COPY)])
  await prepareGuide(() => {}).catch(() => { checkedAt = 0 })
}

self.addEventListener('message', (event) => {
  const port = event.ports[0], type = event.data && event.data.type
  if (type === 'guide-check') { event.waitUntil(checkGuide(true)); return }
  if (!port || (type !== 'guide-status' && type !== 'guide-prepare')) return
  event.waitUntil((type === 'guide-prepare' ? prepareGuide((p) => port.postMessage(p)) : guideStatus())
    .then((s) => port.postMessage({ ...s, done: 1, total: 1, finished: true }))
    .catch(async (e) => port.postMessage({ ...(await guideStatus()), done: 0, total: 1, finished: true, error: String(e && e.message || e) })))
})

let portalAt = 0
/** After /portal loads, the rest of the pilgrim's screens are saved too (at most once an hour). */
async function keepWholePortal() {
  if (Date.now() - portalAt < 3600_000) return
  portalAt = Date.now()
  await Promise.all([...PORTAL_PAGES, ...PORTAL_DATA].map((path) => fetch(path, { credentials: 'same-origin' }).then((r) => {
    if (isLogin(r)) return caches.delete(WALLET)
    return r.ok && !r.redirected && keepPage(WALLET, path, r)
  }).catch(() => {})))
}

async function keepContact() {
  const r = await fetch(CONTACT_URL)
  if (r.ok) await (await caches.open(CACHE)).put(CONTACT_URL, await stamped(r))
}

/** Moves what an older version saved into this version's cache, so an update never loses the pilgrim's offline copy. */
async function carryOver(prefix, current) {
  for (const name of (await caches.keys()).filter((k) => k.startsWith(prefix) && k !== current)) {
    const from = await caches.open(name), to = await caches.open(current)
    for (const request of await from.keys()) {
      if (!(await to.match(request))) { const hit = await from.match(request); if (hit) await to.put(request, hit) }
    }
    await caches.delete(name)
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => keepContact().catch(() => {})).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    // The build files go along too: a saved page still needs the styles and scripts of the build it came from.
    // Files this version precached are fresher and are not overwritten.
    carryOver('wallet-', WALLET)
      .then(() => carryOver('guide-', GUIDE))
      .then(() => carryOver('siraj-static-', CACHE))
      .then(() => self.clients.claim()),
  )
})

const isStaticAsset = (url) =>
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
  url.pathname.startsWith('/fonts/') ||
  url.pathname.startsWith('/api/guide/picture/') || // the guide's pictures: the address changes with the picture
  url.pathname.startsWith('/audio/') || // approved recordings
  (url.pathname.startsWith('/media/') && /\.(jpg|png|webp)$/.test(url.pathname))

/** No connection: the home screen opens the saved trip, else the guide, else the offline notice. */
async function offlinePage(url) {
  if (url.pathname === '/' || url.pathname === '/portal') {
    if (url.pathname === '/' && await (await caches.open(WALLET)).match('/portal')) return Response.redirect('/portal', 302)
    if (await (await caches.open(GUIDE)).match('/guide')) return Response.redirect('/guide', 302)
  }
  return caches.match(OFFLINE_URL)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  // The language switcher (GET link or older POST form to /lang): let it through, and drop the pages saved in the old language.
  if (new URL(request.url).pathname === '/lang') { event.waitUntil(forgetLanguage()); return }
  // Signing out of the portal: the saved wallet goes with the session, even if the page's own script did not run.
  if (request.method === 'POST' && new URL(request.url).pathname === '/portal/do/logout' && new URL(request.url).origin === self.location.origin) {
    event.waitUntil(caches.delete(WALLET)); return
  }
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // The sign-in page opens only for someone who is not signed in (/login sends a signed-in pilgrim to /portal).
  // A session that ended reaches it through a redirect the worker cannot read, so it clears the saved wallet here.
  if (url.pathname === '/login' && request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok && !response.redirected) event.waitUntil(caches.delete(WALLET))
      return response
    }).catch(() => offlinePage(url)))
    return
  }

  // Only plain page and file loads: not a download (?download=1) or the app's own data requests (RSC).
  if (isWallet(url) && !url.search && !request.headers.get('RSC')) {
    event.respondWith(
      fetch(request).then((response) => {
        // Sent to the sign-in page: the session is over, so the saved wallet goes too.
        if (isLogin(response)) { event.waitUntil(caches.delete(WALLET)); return response }
        if (response.ok && !response.redirected) {
          event.waitUntil(keepPage(WALLET, url.pathname, response.clone()).then(() => (url.pathname === '/portal' ? keepWholePortal() : undefined)))
        }
        return response
      }).catch(() => caches.open(WALLET).then((cache) => cache.match(url.pathname)).then((hit) => hit || (request.mode === 'navigate' ? offlinePage(url) : Response.error()))),
    )
    return
  }
  if (isGuide(url) && request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) event.waitUntil(keepPage(GUIDE, url.pathname, response.clone()).then(keepWholeGuide).then(() => checkGuide()))
        // Everything in it was withdrawn: the saved copy goes too.
        else if (response.status === 404 || response.status === 410) event.waitUntil(caches.open(GUIDE).then((c) => c.delete(url.pathname)))
        return response
      }).catch(() => caches.open(GUIDE).then((cache) => cache.match(url.pathname)).then((hit) => hit || caches.match(OFFLINE_URL))),
    )
    return
  }
  if (url.pathname === CONTACT_URL) {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) { const copy = response.clone(); event.waitUntil(stamped(copy).then((s) => caches.open(CACHE).then((c) => c.put(CONTACT_URL, s)))) }
        return response
      }).catch(() => caches.match(CONTACT_URL).then((hit) => hit || Response.error())),
    )
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => { event.waitUntil(checkGuide()); return response }).catch(() => offlinePage(url)))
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
    // The server sends the booking's language with each push (ADR-011); Arabic when it does not say.
    dir: msg.lang === 'en' ? 'ltr' : 'rtl',
    lang: /^(ar|en|ur)$/.test(msg.lang || '') ? msg.lang : 'ar',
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
