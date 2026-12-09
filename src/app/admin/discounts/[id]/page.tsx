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
      <Link className="adm-link adm-back" href="/admin/discounts">→ الخصومات</Link>
      <header className="adm-top"><div><h1 className="h" dir="ltr" style={{ textAlign: 'right' }}>{c.code}</h1><p>{money(c.amount)} ر.ق · استُخدم {c.uses}{c.max_uses != null ? ` من ${c.max_uses}` : ''}</p></div></header>
      {done && <p className="adm-ok" role="status">{done === 'added' ? 'أُنشئ الكوبون. ضعه في إعلان الرحلة.' : 'حُفظ.'}</p>}
      {error && <p className="reg-warn" role="alert">{COUPON_ERRORS[error] ?? 'راجع البيانات.'}</p>}
      <CouponForm c={c} used={c.bookings.length > 0}
        trips={trips.map((t) => ({ id: t.id, label: `${t.name} · ${dayMonth(t.depart_date)}` }))}
        campaigns={campaigns.map((k) => ({ id: k.id, name: k.name }))} />
      <section className="adm-form staff-sec" aria-labelledby="cp-b">
        <h2 id="cp-b">الحجوزات التي استخدمته</h2>
        {c.bookings.length ? (
          <ul className="crm-bookings">
            {c.bookings.map((b) => (
              <li key={b.booking_id}><Link href={`/admin/bookings/${b.booking_id}`}><span><b>{b.name}</b> · {b.trip}<small>{STATUS[b.status] ?? b.status} · {qatarStamp(b.created_at)}</small></span><span className="crm-num" dir="ltr">{b.number} ‹</span></Link></li>
            ))}
          </ul>
        ) : <p className="staff-note">لم يُستخدم بعد.</p>}
      </section>
    </main>
  )
}
