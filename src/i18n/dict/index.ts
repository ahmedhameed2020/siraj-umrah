/**
 * All dictionaries, and `pickMessages` for handing a slice to client components.
 * Server-side only by convention: a client component that imported this would ship every language.
 */
import type { Locale } from '../config'
import type { Messages, Namespace } from '../t'
import { ar } from './ar'
import { en } from './en'
import { ur } from './ur'
import type { Dict } from './types'

export type { Dict } from './types'

export const DICTS: Record<Locale, Dict> = { ar, en, ur }

/**
 * The namespaces a client subtree needs, in one language, as plain JSON (safe to pass as a prop):
 *   <I18nProvider locale={locale} messages={pickMessages(locale, ['portal'])}>…</I18nProvider>
 */
export function pickMessages<N extends Namespace>(locale: Locale, namespaces: readonly N[]): Pick<Dict, N> {
  const dict = DICTS[locale]
  return Object.fromEntries(namespaces.map((n) => [n, dict[n]])) as Pick<Dict, N>
}

export type { Messages }
