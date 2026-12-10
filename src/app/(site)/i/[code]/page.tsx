import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { normaliseCode } from '@/lib/discounts'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { codeForLink, recordOpen } from '@/lib/referrals'
import { getSettings, listOpenTrips, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ code: string }> }

async function load(raw: string) {
  const db = await getDb()
  const code = await codeForLink(db, normaliseCode(decodeURIComponent(raw)))
  return { db, code: code?.active ? code : null }
}

const inviter = (name: string | null) => name?.trim() || 'صديقك'

/** What WhatsApp shows when the link is pasted: the inviter's first name and the gift. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await load((await params).code)
  if (!code) return { title: 'سجّل في رحلة العمرة' }
  const title = `${inviter(code.referrer_name)} يدعوك لعمرة مع سراج الحرمين`
  const description = `خصم ${code.amount} ر.ق على أول عمرة لك معنا، من الدوحة إلى الحرمين بالحافلة.`
  return {
    title, description, robots: { index: false },
    openGraph: { title, description, url: `/i/${code.code}`, images: [{ url: '/og-v2.jpg', width: 1200, height: 630, alt: 'حملة سراج الحرمين' }] },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-v2.jpg'] },
  }
}

export default async function InvitePage({ params }: Props) {
  const { db, code } = await load((await params).code)
  if (!code) redirect('/register')
  const h = await headers()
  await recordOpen(db, code.id, { ip: h.get('cf-connecting-ip') ?? h.get('x-forwarded-for') ?? '', userAgent: h.get('user-agent') ?? '', now: new Date() })
  const [trips, settings] = await Promise.all([listOpenTrips(db, qatarDate(new Date())), getSettings(db)])
  const trip = trips[0]
  const name = inviter(code.referrer_name)

  return (
    <>
      <SiteHeader mini phone={settings.phone} back={`/i/${encodeURIComponent(code.code)}`} />
      <main className="inv">
        <span className="inv-badge">دعوة خاصة من {name}</span>
        <h1>{name} يدعوك لأداء العمرة معنا</h1>
        <p className="inv-lead">اعتمر {name} مع حملة سراج الحرمين، ويحب لك ما أحبه لنفسه. سجّل من هذه الدعوة ويُخصم لك المبلغ من أول حجز.</p>
        <div className="inv-gift"><b>{code.amount} ر.ق</b><span>خصم على أول عمرة لك معنا</span></div>
        {trip ? (
          <>
            <div className="inv-trip"><p><b>{trip.name}</b></p><p>{dateRange(trip.depart_date, trip.return_date)} · من الدوحة بالحافلة</p></div>
            <Link className="btn" href={`/register?trip=${encodeURIComponent(trip.id)}&code=${encodeURIComponent(code.code)}`}>سجّل الآن بالخصم</Link>
          </>
        ) : (
          <div className="inv-trip"><p>لا رحلة مفتوحة للتسجيل الآن. احفظ هذا الرابط، فالخصم ينتظرك في الرحلة القادمة.</p></div>
        )}
        <p className="inv-fine">الخصم لمن يحجز معنا أول مرة، ويُطبَّق تلقائيًا في صفحة المراجعة. كود الدعوة: <span dir="ltr">{code.code}</span></p>
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
