import type { Metadata } from 'next'
import { brand } from '@/lib/brand'
import Link from 'next/link'
import { getTr } from '@/i18n/server'
import { getDb } from '@/lib/env'
import { verifyPaper } from '@/lib/papers'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('site.verify.metaTitle'), robots: { index: false, follow: false } }
}

/** Where a paper's QR leads: says whether the paper is genuine, with as little personal detail as possible. */
export default async function VerifyPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params
  const { t, fmt } = await getTr()
  const db = await getDb()
  const [v, settings] = await Promise.all([/^[\w-]{8,64}$/.test(id) ? verifyPaper(db, kind, id) : null, getSettings(db)])
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  return (
    <main className="verify">
      <img src="/media/emblem.jpg" alt="" width={72} height={75} />
      <p className="verify-org">{brand(settings).name_ar}</p>
      {!v && (
        <section className="verify-card bad">
          <h1>{t('site.verify.notFoundTitle')}</h1>
          <p>{t('site.verify.notFoundText')}</p>
        </section>
      )}
      {v && (
        <section className={`verify-card ${v.state === 'valid' ? 'ok' : 'bad'}`}>
          <h1>{t(v.state === 'valid' ? 'site.verify.valid' : 'site.verify.cancelled', { title: v.title })}</h1>
          <dl>
            <div><dt>{t('site.verify.number')}</dt><dd dir="ltr">{v.number}</dd></div>
            <div><dt>{t('site.verify.date')}</dt><dd>{fmt.date(v.date)}</dd></div>
            <div><dt>{t('site.verify.name')}</dt><dd>{v.name}</dd></div>
            {v.trip && <div><dt>{t('site.verify.trip')}</dt><dd>{v.trip}</dd></div>}
            {v.amount != null && <div><dt>{t('site.verify.amount')}</dt><dd>{fmt.money(v.amount)}</dd></div>}
            {v.held != null && <div><dt>{t('site.verify.held')}</dt><dd>{v.held ? t('site.verify.heldCount', { count: v.held }) : t('site.verify.allReturned')}</dd></div>}
          </dl>
          <p className="reg-hint">{t('site.verify.privacy')}</p>
        </section>
      )}
      {digits && <a className="back" href={`https://wa.me/${digits}`}>{t('site.verify.contact')}</a>}
      <Link className="adm-link" href="/">{t('site.verify.home')}</Link>
    </main>
  )
}
