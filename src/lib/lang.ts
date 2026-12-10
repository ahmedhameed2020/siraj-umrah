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

/**
 * Validates and applies a language choice: same-origin form posts only, a known language, the cookie for a year,
 * the signed-in booking's `lang`, then a 303 back to a local page. An unknown language just goes back unchanged.
 */
export async function handleLang(request: Request, deps: LangDeps): Promise<Response> {
  const origin = request.headers.get('origin')
  if (origin && origin !== 'null' && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const form = await request.formData().catch(() => new FormData())
  const back = safeBack(form.get('back'), request.url)
  const go = () => new Response(null, { status: 303, headers: { Location: new URL(back, request.url).toString(), 'Cache-Control': 'no-store' } })
  const lang = form.get('lang')
  if (!isLocale(lang)) return go()
  await deps.setCookie(lang)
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
