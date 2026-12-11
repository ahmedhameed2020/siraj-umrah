import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { normaliseCode } from '@/lib/discounts'
import { getDb } from '@/lib/env'
import { getTr } from '@/i18n/server'
import { codeForLink, recordOpen } from '@/lib/referrals'
import { forgiveHit, rateLimit } from '@/lib/guard'
import { signingKey } from '@/lib/session'
import { getSettings, listOpenTrips, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ code: string }> }

async function load(raw: string) {
  const db = await getDb()
  const code = await codeForLink(db, normaliseCode(decodeURIComponent(raw)))
  return { db, code: code?.active ? code : null }
}

const inviter = (name: string | null, friend: string) => name?.trim() || friend

/** What WhatsApp shows when the link is pasted: the inviter's first name and the gift. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ t, fmt }, { code }] = await Promise.all([getTr(), params.then((p) => load(p.code))])
  if (!code) return { title: t('site.invite.metaFallback') }
  const title = t('site.invite.metaTitle', { name: inviter(code.referrer_name, t('site.invite.friend')) })
  const description = t('site.invite.metaDescription', { amount: fmt.number(code.amount) })
  return {
    title, description, robots: { index: false },
    openGraph: { title, description, url: `/i/${code.code}`, images: [{ url: '/og-v2.jpg', width: 1200, height: 630, alt: t('common.brand.name') }] },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-v2.jpg'] },
  }
}

/** Codes one device may get wrong: enough for typos, far too few to walk through a name's codes. */
const MISS_LIMITS = [{ minutes: 15, max: 10 }, { minutes: 24 * 60, max: 40 }]

export default async function InvitePage({ params }: Props) {
  const { t, fmt } = await getTr()
  const h = await headers()
  const db = await getDb()
  const visitor = h.get('cf-connecting-ip') ?? 'unknown'
  const now = new Date()
  const key = await signingKey(db)
  // Every look-up is counted first and a code that exists is forgiven, so only wrong codes use up the allowance.
  if (!(await rateLimit(db, 'invite', visitor, key, now, MISS_LIMITS)).ok) redirect('/register')
  const { code } = await load((await params).code)
  if (!code) redirect('/register')
  await forgiveHit(db, 'invite', visitor, key, now)
  await recordOpen(db, code.id, { ip: h.get('cf-connecting-ip') ?? h.get('x-forwarded-for') ?? '', userAgent: h.get('user-agent') ?? '', now: new Date() })
  const [trips, settings] = await Promise.all([listOpenTrips(db, qatarDate(new Date())), getSettings(db)])
  const trip = trips[0]
  const name = inviter(code.referrer_name, t('site.invite.friend'))

  return (
    <>
      <SiteHeader mini phone={settings.phone} back={`/i/${encodeURIComponent(code.code)}`} />
      <main className="inv">
        <span className="inv-badge">{t('site.invite.badge', { name })}</span>
        <h1>{t('site.invite.title', { name })}</h1>
        <p className="inv-lead">{t('site.invite.lead', { name })}</p>
        <div className="inv-gift"><b>{t('site.invite.giftAmount', { amount: fmt.number(code.amount) })}</b><span>{t('site.invite.gift')}</span></div>
        {trip ? (
          <>
            <div className="inv-trip"><p><b>{trip.name}</b></p><p>{t('site.invite.tripLine', { dates: fmt.range(trip.depart_date, trip.return_date) })}</p></div>
            <Link className="btn" href={`/register?trip=${encodeURIComponent(trip.id)}&code=${encodeURIComponent(code.code)}`}>{t('site.invite.go')}</Link>
          </>
        ) : (
          <div className="inv-trip"><p>{t('site.invite.none')}</p></div>
        )}
        <p className="inv-fine">{t('site.invite.fine')} <span dir="ltr">{code.code}</span></p>
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
