/**
 * The request's language on the server (ADR-011): the `lang` cookie → the signed-in booking's `bookings.lang` →
 * Accept-Language → Arabic. Server-only (reads cookies/headers); the pure precedence lives in config.resolveLocale.
 */
import { cookies, headers } from 'next/headers'
import { cache } from 'react'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, isLocale, resolveLocale, type Locale } from './config'

/** The language this device chose with the switcher, or null if it never chose. */
export async function cookieLocale(): Promise<Locale | null> {
  const value = (await cookies()).get(LANG_COOKIE)?.value
  return isLocale(value) ? value : null
}

/** The saved language of the booking signed in on this device; null when no one is signed in or the database is unreachable. */
export async function bookingLocale(db?: Db): Promise<Locale | null> {
  try {
    const d = db ?? await getDb()
    const id = await getPilgrimBooking(d)
    if (!id) return null
    const row = await d.first<{ lang: string }>('SELECT lang FROM bookings WHERE id = ?', id)
    return isLocale(row?.lang) ? row.lang : null
  } catch {
    // The shell must render offline-cached and on errors: no language preference is not a failure.
    return null
  }
}

/** The language of this request. Cached per request, so layouts and pages may all call it. */
export const getLocale = cache(async (): Promise<Locale> => {
  // Cookies and headers are read outside any try/catch, so Next sees the dynamic use.
  const [jar, head] = await Promise.all([cookies(), headers()])
  const cookie = jar.get(LANG_COOKIE)?.value
  if (isLocale(cookie)) return cookie
  return resolveLocale({ cookie, booking: await bookingLocale(), acceptLanguage: head.get('accept-language') })
})

/** Remembers the language on this device for a year. Only in a route handler or server action. */
export async function setLocaleCookie(locale: Locale): Promise<void> {
  (await cookies()).set(LANG_COOKIE, locale, { path: '/', maxAge: LANG_COOKIE_MAX_AGE, sameSite: 'lax', secure: true, httpOnly: true })
}
