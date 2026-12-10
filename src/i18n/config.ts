/**
 * Languages of the pilgrim/visitor side (ADR-011). Pure: safe to import from server, client and tests.
 * The staff panel (/admin) stays Arabic and never reads any of this.
 */

export const LOCALES = ['ar', 'en', 'ur'] as const
export type Locale = (typeof LOCALES)[number]
export type Dir = 'rtl' | 'ltr'

export const DEFAULT_LOCALE: Locale = 'ar'

/** The cookie that remembers the chosen language on this device (set by POST /lang, one year). */
export const LANG_COOKIE = 'lang'
export const LANG_COOKIE_MAX_AGE = 365 * 86_400

export const isLocale = (value: unknown): value is Locale => typeof value === 'string' && (LOCALES as readonly string[]).includes(value)

export const dirOf = (locale: Locale): Dir => (locale === 'en' ? 'ltr' : 'rtl')

/** BCP-47 tag for Intl. Latin digits everywhere (the site has always shown 1, 2, 3). */
export function intlTag(locale: Locale): string {
  // English: British conventions (day before month, «18 December 2026»), which also match how Qatar writes dates.
  return locale === 'en' ? 'en-GB' : locale === 'ur' ? 'ur-PK-u-nu-latn' : 'ar-QA-u-nu-latn'
}

/** Each language in its own words: what the switcher shows. */
export const LOCALE_NAMES: Record<Locale, string> = { ar: 'العربية', en: 'English', ur: 'اردو' }
/** The compact label for the segmented switcher. */
export const LOCALE_SHORT: Record<Locale, string> = { ar: 'ع', en: 'English', ur: 'اردو' }
/** The tiny label beside the globe chip. */
export const LOCALE_CHIP: Record<Locale, string> = { ar: 'ع', en: 'EN', ur: 'اردو' }

/**
 * The best supported language from an Accept-Language header, by q-value then order; null when none matches.
 * «ur-PK», «en-GB», «ar-QA» all count for their base language.
 */
export function negotiate(header: string | null | undefined): Locale | null {
  if (!header) return null
  const wanted = header.split(',').map((part, i) => {
    const [tag, ...params] = part.trim().split(';')
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    return { base: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.slice(2)) : 1, i }
  }).filter((w) => w.base && Number.isFinite(w.q) && w.q > 0)
  wanted.sort((a, b) => b.q - a.q || a.i - b.i)
  return wanted.map((w) => w.base).find(isLocale) ?? null
}

/**
 * The language of a request, by precedence (spec «Architecture»):
 * the `lang` cookie → the signed-in booking's `bookings.lang` → Accept-Language → Arabic.
 */
export function resolveLocale(input: { cookie?: string | null; booking?: string | null; acceptLanguage?: string | null }): Locale {
  if (isLocale(input.cookie)) return input.cookie
  if (isLocale(input.booking)) return input.booking
  return negotiate(input.acceptLanguage) ?? DEFAULT_LOCALE
}
