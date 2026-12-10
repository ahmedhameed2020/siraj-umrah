import type { Metadata } from 'next'
import { SiteFooter } from '@/components/SiteFooter'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('site.terms.title') }
}

/** The sections and their items, in order (site.terms.<section>.<item>). The Arabic text is the binding one. */
const SECTIONS = [
  ['booking', ['a', 'b', 'c']],
  ['cancel', ['a', 'b', 'c', 'd']],
  ['visa', ['a', 'b', 'c']],
  ['stay', ['a', 'b', 'c']],
  ['data', ['a', 'b']],
] as const

// Hidden until the campaign settles its cancellation and refund policy: the draft still has blanks, and the
// signed contract has no such terms yet. Set to true once the text is final.
const PUBLISHED = false

export default async function TermsPage() {
  if (!PUBLISHED) notFound()
  const { locale, t } = await getTr()
  const settings = await getSettings(await getDb())
  const phone = settings.phone ?? ''
  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <Link className="h-pill" href="/login">{t('shell.titles.portal')}</Link>
      </header>
      <div className="acc-head">
        <h1>{t('site.terms.title')}</h1>
        <p>{t('site.terms.lead')}</p>
      </div>
      <main className="page-narrow">
        {locale !== 'ar' && <p className="draft-note">{t('site.terms.prevails')}</p>}
        <p className="draft-note">{t('site.terms.draft')}</p>

        {SECTIONS.map(([key, items]) => (
          <section key={key}>
            <h2 className="h">{t(`site.terms.${key}.title`)}</h2>
            <ul>{items.map((i) => <li key={i}>{t(`site.terms.${key}.${i}` as `site.terms.booking.a`)}</li>)}</ul>
          </section>
        ))}

        <h2 className="h">{t('site.terms.contactTitle')}</h2>
        <p style={{ margin: '6px 0 0' }}>
          {t('site.terms.contactLine', { no: settings.license_no ?? '' })}<br />
          <a href={`tel:+${phone.replace(/\D/g, '')}`} dir="ltr">{phone}</a> · {settings.office_address}
        </p>
      </main>
      <SiteFooter settings={settings} />
    </div>
  )
}
