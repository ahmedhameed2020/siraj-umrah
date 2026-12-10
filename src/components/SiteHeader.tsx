import Link from 'next/link'
import { LangChip } from '@/components/LangSwitcher'
import { getTr } from '@/i18n/server'

/** The older marketing header (/i/[code], ComingSoon). `back` is where the language chip returns to. */
export async function SiteHeader({ nav = false, mini = false, phone, back = '/' }: { nav?: boolean; mini?: boolean; phone?: string; back?: string }) {
  const { t } = await getTr()
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand">
          <img src="/media/emblem.jpg" alt="" width={54} height={56} />
          <span>{t('common.brand.full')}</span>
        </Link>
        {nav && (
          <nav className="nav">
            <a href="#trips">{t('shell.header.trips')}</a>
            <a href="#program">{t('shell.header.program')}</a>
            <a href="#hotel">{t('shell.header.hotel')}</a>
            <a href="#prices">{t('shell.header.services')}</a>
          </nav>
        )}
        <LangChip back={back} />
        {mini ? (
          phone ? <a className="header-call" href={`tel:+${phone.replace(/\D/g, '')}`}>{t('shell.header.call')}</a> : null
        ) : (
          <div className="header-actions">
            <Link className="ghost" href="/login">{t('common.actions.myBooking')}</Link>
            <Link className="btn" href="/register">{t('common.actions.register')}</Link>
          </div>
        )}
      </div>
    </header>
  )
}
