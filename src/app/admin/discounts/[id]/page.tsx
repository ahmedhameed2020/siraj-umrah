import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCoupon } from '@/lib/discounts'
import { listCampaigns } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { dayMonth, money, qatarStamp } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { CouponForm } from '../CouponForm'
import { COUPON_ERRORS } from '../errors'
import { Notice, PageHead, Section } from '@/components/form/Form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كوبون' }

const STATUS: Record<string, string> = { pending: 'بانتظار الدفع', review: 'قيد المراجعة', paid: 'مؤكَّد', expired: 'انتهت مهلته — عاد الكوبون متاحًا', cancelled: 'ملغى — عاد الكوبون متاحًا' }

export default async function CouponPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const { id } = await params
  const c = await getCoupon(db, id)
  if (!c) notFound()
  const { done, error } = await searchParams
  const [trips, campaigns] = await Promise.all([listTrips(db), listCampaigns(db)])
  return (
    <main className="adm-main crm-page">
      <PageHead back={{ href: '/admin/discounts', label: 'الخصومات' }} title={c.code} pill={c.active ? { text: 'فعّال' } : { text: 'موقوف', tone: 'off' }}
        sub={`${money(c.amount)} ر.ق · استُخدم ${c.uses}${c.max_uses != null ? ` من ${c.max_uses}` : ''}`} />
      {done && <Notice tone="ok">{done === 'added' ? 'أُنشئ الكوبون. ضعه في إعلان الرحلة.' : 'حُفظ.'}</Notice>}
      {error && <Notice tone="bad">{COUPON_ERRORS[error] ?? 'راجع البيانات.'}</Notice>}
      <CouponForm c={c} used={c.bookings.length > 0}
        trips={trips.map((t) => ({ id: t.id, label: `${t.name} · ${dayMonth(t.depart_date)}` }))}
        campaigns={campaigns.map((k) => ({ id: k.id, name: k.name }))} />
      <div className="fx-form" style={{ marginTop: 14 }}><Section title="الحجوزات التي استخدمته" hint="الأحدث أولًا.">
        {c.bookings.length ? (
          <ul className="crm-bookings">
            {c.bookings.map((b) => (
              <li key={b.booking_id}><Link href={`/admin/bookings/${b.booking_id}`}><span><b>{b.name}</b> · {b.trip}<small>{STATUS[b.status] ?? b.status} · {qatarStamp(b.created_at)}</small></span><span className="crm-num" dir="ltr">{b.number} ‹</span></Link></li>
            ))}
          </ul>
        ) : <p className="fx-note">لم يُستخدم بعد.</p>}
      </Section></div>
    </main>
  )
}
