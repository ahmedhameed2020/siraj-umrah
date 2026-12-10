'use client'
/**
 * Client side of the dictionaries (ADR-011). The (site) root layout already provides `common` and `shell`;
 * a page whose client components need more wraps them in another provider with just those namespaces —
 * the slices merge, so inner components still see `common` and `shell`:
 *
 *   // server page
 *   const { locale } = await getTr()
 *   return <I18nProvider locale={locale} messages={pickMessages(locale, ['portal'])}><WalletClient /></I18nProvider>
 *
 *   // client component
 *   const { t, fmt, dir } = useT()
 *   return <button>{t('portal.wallet.open')}</button>
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { DEFAULT_LOCALE, dirOf, type Dir, type Locale } from './config'
import { formatters, type Formatters } from './format'
import { makeT, type Messages, type TFunction } from './t'

interface Ctx { locale: Locale; messages: Messages }
const I18nContext = createContext<Ctx | null>(null)

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const parent = useContext(I18nContext)
  const value = useMemo<Ctx>(() => ({
    locale,
    // Same language as the outer provider: keep its namespaces and add these.
    messages: parent && parent.locale === locale ? { ...parent.messages, ...messages } : messages,
  }), [locale, messages, parent])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export interface UseT { locale: Locale; dir: Dir; t: TFunction; fmt: Formatters }

/** `t`, `fmt`, the locale and its direction, from the nearest I18nProvider. Outside any provider: Arabic with no strings (keys show). */
export function useT(): UseT {
  const ctx = useContext(I18nContext)
  const locale = ctx?.locale ?? DEFAULT_LOCALE
  const messages = ctx?.messages
  return useMemo(() => ({ locale, dir: dirOf(locale), t: makeT(locale, messages ?? {}), fmt: formatters(locale) }), [locale, messages])
}

/** Just the locale, for components that only switch layout. */
export function useLocale(): Locale {
  return useContext(I18nContext)?.locale ?? DEFAULT_LOCALE
}
