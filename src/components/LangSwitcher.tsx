'use client'
/**
 * The language switcher (ADR-011). Plain links to /lang?to=…&back=…, so it works with JavaScript off, before
 * hydration and in browsers that get in the way of a form post plus redirect; /lang sets the cookie (and the
 * signed-in booking's language) and redirects back to `back`.
 *
 *   <LangSwitcher back="/login" />            segmented ع / English / اردو (top of /login and /register, help row)
 *   <LangChip back={path} />                   globe chip with a small menu (AppBar trailing slot, marketing header)
 */
import { useT } from '@/i18n/client'
import { LOCALES, LOCALE_CHIP, LOCALE_NAMES, LOCALE_SHORT, type Locale } from '@/i18n/config'

/** Only a same-site path goes back; anything else becomes the home page (the server checks again). */
const safeBack = (back: string | undefined) => (back && back.startsWith('/') && !back.startsWith('//') ? back : '/')

function Options({ current, back }: { current: Locale; back: string }) {
  const to = safeBack(back)
  return (
    <>
      {LOCALES.map((l) => (
        <a
          key={l} href={`/lang?to=${l}&back=${encodeURIComponent(to)}`} hrefLang={l} lang={l} dir={l === 'en' ? 'ltr' : 'rtl'}
          aria-current={l === current ? 'true' : undefined} title={LOCALE_NAMES[l]} rel="nofollow"
        >{LOCALE_SHORT[l]}</a>
      ))}
    </>
  )
}

/** Segmented ع / English / اردو. */
export function LangSwitcher({ back, className }: { back: string; className?: string }) {
  const { t, locale } = useT()
  return (
    <nav className={`lang-seg${className ? ` ${className}` : ''}`} aria-label={t('common.lang.choose')}>
      <Options current={locale} back={back} />
    </nav>
  )
}

function Globe() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 9h17M3.5 15h17M12 3c2.5 2.6 3.6 5.6 3.6 9s-1.1 6.4-3.6 9c-2.5-2.6-3.6-5.6-3.6-9S9.5 5.6 12 3Z" /></svg>
}

/** A globe chip; tapping opens the three languages as links (a <details>, no script needed). */
export function LangChip({ back, className }: { back: string; className?: string }) {
  const { t, locale } = useT()
  return (
    <details className={`lang-chip${className ? ` ${className}` : ''}`}>
      <summary aria-label={t('common.lang.current', { name: LOCALE_NAMES[locale] })} title={t('common.lang.change')}>
        <Globe /><span aria-hidden="true">{LOCALE_CHIP[locale]}</span>
      </summary>
      <nav className="lang-menu" aria-label={t('common.lang.choose')}>
        <Options current={locale} back={back} />
      </nav>
    </details>
  )
}
