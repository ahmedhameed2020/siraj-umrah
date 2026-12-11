/**
 * The language switch (ADR-011): POST /lang with `lang` and `back`. Kept apart from the route file so tests can drive
 * it with a test database and a fake cookie jar.
 */
import type { Db } from './db'
import { isLocale, type Locale } from '@/i18n/config'

/** Saves a booking's language (push texts and messages follow it). */
export async function setBookingLang(db: Db, bookingId: string, lang: Locale): Promise<void> {
  if (!isLocale(lang)) return
  await db.run('UPDATE bookings SET lang = ? WHERE id = ?', lang, bookingId)
}

/** A path on this site to go back to; anything else (another site, `//host`, a script URL) becomes «/». */
export function safeBack(back: unknown, base: string): string {
  if (typeof back !== 'string' || !back.startsWith('/') || back.startsWith('//') || back.startsWith('/\\')) return '/'
  try {
    const url = new URL(back, base)
    if (url.origin !== new URL(base).origin) return '/'
    // Dot segments are only resolved here (`/.//host` becomes `//host`), so the result is checked again.
    if (url.pathname.startsWith('//') || url.pathname.startsWith('/\\')) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}

export interface LangDeps {
  db: () => Promise<Db>
  /** The booking signed in on this device, or null. */
  booking: (db: Db) => Promise<string | null>
  setCookie: (lang: Locale) => Promise<void>
}

/** Sets the cookie, saves the booking's language when allowed, then a 303 back to a local page. */
async function applyLang(request: Request, lang: unknown, backRaw: unknown, deps: LangDeps, saveBooking: boolean): Promise<Response> {
  const back = safeBack(backRaw, request.url)
  const go = () => new Response(null, { status: 303, headers: { Location: new URL(back, request.url).toString(), 'Cache-Control': 'no-store' } })
  if (!isLocale(lang)) return go()
  await deps.setCookie(lang)
  if (!saveBooking) return go()
  try {
    const db = await deps.db()
    const bookingId = await deps.booking(db)
    if (bookingId) await setBookingLang(db, bookingId, lang)
  } catch (e) {
    // The cookie alone already switches the screens; the booking catches up at the next sign-in.
    console.error(e)
  }
  return go()
}

/**
 * POST /lang (`lang`, `back`): same-origin form posts only. Kept for pages and devices still holding the old forms.
 */
export async function handleLang(request: Request, deps: LangDeps): Promise<Response> {
  const origin = request.headers.get('origin')
  if (origin && origin !== 'null' && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const form = await request.formData().catch(() => new FormData())
  return applyLang(request, form.get('lang'), form.get('back'), deps, true)
}

/**
 * GET /lang?to=en&back=/portal — the switcher's links. A plain link works in every browser, including ones that
 * interfere with a form post followed by a redirect (seen on Brave for Android). Changing the language is harmless,
 * but the booking's saved language (which push texts follow) only changes when the link was followed on this site.
 */
export async function handleLangGet(request: Request, deps: LangDeps): Promise<Response> {
  const url = new URL(request.url)
  const site = request.headers.get('sec-fetch-site')
  const ours = site === null || site === 'same-origin' || site === 'none'
  return applyLang(request, url.searchParams.get('to'), url.searchParams.get('back'), deps, ours)
}
