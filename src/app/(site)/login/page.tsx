import type { Metadata } from 'next'
import { KeepFields } from '@/components/KeepFields'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LangSwitcher } from '@/components/LangSwitcher'
import { SiteFooter } from '@/components/SiteFooter'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('site.login.title') }
}

const INSIDE = [
  { d: 'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', key: 'status' },
  { d: 'M7 3h7l4 4v14H7zM10 12h5M10 16h5', key: 'docs' },
  { d: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20', key: 'guide' },
] as const

const KEEP = ['id', 'phone']

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { t } = await getTr()
  const db = await getDb()
  if (await getPilgrimBooking(db)) redirect('/portal')
  const [settings, params] = await Promise.all([getSettings(db), searchParams])
  const error = params.error === 'wrong' || params.error === 'locked' ? t(`site.login.errors.${params.error}`) : null
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  return (
    <div className="home acc">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <Link className="h-pill" href="/register">{t('common.actions.register')}</Link>
      </header>
      <LangSwitcher back="/login" className="lang-top" />

      <div className="acc-head">
        <h1>{t('site.login.title')}</h1>
        <p>{t('site.login.lead')}</p>
      </div>

      <main className="acc-body">
        <form id="login-form" method="post" action="/portal/do/login" className="acc-card">
          <KeepFields formId="login-form" names={KEEP} restore={!!error} />
          {error && <p className="acc-error" role="alert">{error}</p>}
          <label className="acc-field">
            <span>{t('site.login.idLabel')} <small>{t('site.login.idHint')}</small></span>
            <input name="id" type="text" dir="ltr" autoComplete="off" autoCapitalize="characters" required />
          </label>
          <label className="acc-field">
            <span>{t('site.login.phoneLabel')} <small>{t('site.login.phoneHint')}</small></span>
            <input name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" maxLength={20} required />
          </label>
          <button className="acc-go" type="submit">{t('site.login.go')}</button>
        </form>

        <section className="acc-inside" aria-labelledby="inside-h">
          <h2 id="inside-h">{t('site.login.insideTitle')}</h2>
          <ul>
            {INSIDE.map((i) => (
              <li key={i.key}>
                <i><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={i.d} /></svg></i>
                <span><b>{t(`site.login.inside.${i.key}.b`)}</b><small>{t(`site.login.inside.${i.key}.s`)}</small></span>
              </li>
            ))}
          </ul>
        </section>

        <div className="acc-help">
          <p>{t('site.login.helpQ')}</p>
          <a href={`https://wa.me/${digits}?text=${encodeURIComponent(t('site.login.waText'))}`}>{t('site.contact.whatsapp')}</a>
        </div>
      </main>

      <SiteFooter settings={settings} />
    </div>
  )
}
