import type { Metadata } from 'next'
import { KeepFields } from '@/components/KeepFields'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LangSwitcher } from '@/components/LangSwitcher'
import { LoginSteps } from '@/components/LoginSteps'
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

      <main className="acc-body lg-body">
        <h1 className="lg-title">{t('site.login.title')}</h1>
        <KeepFields formId="login-form" names={KEEP} restore={!!error} />
        <LoginSteps
          formId="login-form"
          error={error}
          text={{
            stepId: t('site.login.steps.id'), stepPhone: t('site.login.steps.phone'),
            qidQ: t('site.login.qidQ'), qidHint: t('site.login.qidHint'),
            passQ: t('site.login.passQ'), passHint: t('site.login.passHint'),
            usePass: t('site.login.usePass'), useQid: t('site.login.useQid'),
            next: t('site.login.next'), phoneQ: t('site.login.phoneQ'), phoneHint: t('site.login.phoneHint'),
            yourId: t('site.login.yourId'), edit: t('site.login.edit'), go: t('site.login.go'),
          }}
        />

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
