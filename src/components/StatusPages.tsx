'use client'

import Link from 'next/link'
import { useT } from '@/i18n/client'

/** The small header the error and not-found screens share. */
function Top() {
  const { t } = useT()
  return (
    <header className="h-top">
      <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
    </header>
  )
}

/** A page failed while loading. The visitor can try again; nothing they entered is lost by retrying. */
export function ErrorView({ reset }: { reset: () => void }) {
  const { t } = useT()
  return (
    <div className="home acc">
      <Top />
      <div className="acc-head">
        <h1>{t('common.errors.title')}</h1>
        <p>{t('common.errors.text')}</p>
      </div>
      <main className="acc-body">
        <div className="acc-card acc-links">
          <button type="button" className="acc-go" onClick={() => reset()}>{t('common.actions.retry')}</button>
          <Link href="/">{t('common.actions.home')}</Link>
        </div>
      </main>
    </div>
  )
}

/** Any address the site does not know: say so plainly and offer the places people usually look for. */
export function NotFoundView() {
  const { t } = useT()
  return (
    <div className="home acc">
      <Top />
      <div className="acc-head">
        <h1>{t('common.errors.notFoundTitle')}</h1>
        <p>{t('common.errors.notFoundText')}</p>
      </div>
      <main className="acc-body">
        <nav className="acc-card acc-links" aria-label={t('common.errors.usefulLinks')}>
          <Link className="acc-go" href="/">{t('common.actions.home')}</Link>
          <Link href="/login">{t('common.actions.myBooking')}</Link>
          <Link href="/guide">{t('common.actions.guide')}</Link>
        </nav>
      </main>
    </div>
  )
}
