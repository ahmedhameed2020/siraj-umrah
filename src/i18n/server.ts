/**
 * Server helpers (ADR-011). In a server component, layout, route handler or generateMetadata:
 *
 *   const { locale, dir, t, fmt } = await getTr()
 *   return <h1>{t('shell.titles.wallet')}</h1>
 *
 * For a language other than the request's (e.g. a push text in the booking's language): `getT(lang)`.
 */
import { dirOf, type Dir, type Locale } from './config'
import { DICTS, pickMessages } from './dict'
import { formatters, type Formatters } from './format'
import { getLocale } from './locale'
import { makeT, type TFunction } from './t'

export { getLocale, setLocaleCookie, cookieLocale, bookingLocale } from './locale'
export { pickMessages }

/** `t` for one language over its whole dictionary, falling back to Arabic for anything missing. */
export function getT(locale: Locale): TFunction {
  return makeT(locale, DICTS[locale], locale === 'ar' ? undefined : DICTS.ar)
}

export interface Tr { locale: Locale; dir: Dir; t: TFunction; fmt: Formatters }

/** Everything a server component needs for the request's language. */
export async function getTr(): Promise<Tr> {
  const locale = await getLocale()
  return trFor(locale)
}

/** The same bundle for a given language (tests, push texts, messages). */
export function trFor(locale: Locale): Tr {
  return { locale, dir: dirOf(locale), t: getT(locale), fmt: formatters(locale) }
}
