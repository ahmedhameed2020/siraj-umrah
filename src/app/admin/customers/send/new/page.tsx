import Link from 'next/link'
import { SEGMENT_NAMES, draftMessage, isSegment, listCustomers, pickCustomers } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { listCoupons } from '@/lib/discounts'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إرسال إعلان' }

const ERRORS: Record<string, string> = { name: 'اكتب اسمًا للإعلان.', message: 'اكتب نص الرسالة.', segment: 'اختر القائمة.' }

export default async function NewSend({ searchParams }: { searchParams: Promise<{ s?: string; trip?: string; coupon?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const p = await searchParams
  const today = qatarDate(new Date())
  const segment = isSegment(p.s) ? p.s : 'all'
  const [all, trips, coupons] = await Promise.all([listCustomers(db, today), listTrips(db), listCoupons(db)])
  const audience = pickCustomers(all, { segment, includeBlocked: false }).length
  const open = trips.filter((t) => t.status !== 'draft' && t.depart_date >= today).sort((a, b) => a.depart_date.localeCompare(b.depart_date))
  const trip = open.find((t) => t.id === p.trip) ?? open[0] ?? null
  const usable = coupons.filter((c) => c.active && (!c.valid_until || c.valid_until >= today) && (c.max_uses == null || c.uses < c.max_uses) && (!c.trip_id || c.trip_id === trip?.id))
  const coupon = usable.find((c) => c.id === p.coupon) ?? null
  const message = draftMessage(trip ? { name: trip.name, departLabel: dayMonth(trip.depart_date), seatsLeft: Math.max(0, trip.capacity - trip.seats_taken) } : null, coupon)
  const link = (o: { trip?: string; coupon?: string }) => `/admin/customers/send/new?s=${segment}${o.trip ? `&trip=${o.trip}` : ''}${o.coupon ? `&coupon=${o.coupon}` : ''}`

  return (
    <main className="adm-main crm-page">
      <Link className="adm-link adm-back" href={`/admin/customers${segment === 'all' ? '' : `?s=${segment}`}`}>→ العملاء</Link>
      <header className="adm-top"><div><h1 className="h">إرسال إعلان</h1><p>إلى «{SEGMENT_NAMES[segment]}» · {audience.toLocaleString('ar-EG')} شخصًا. ترسل لكل واحد بضغطة، على دفعات كل يوم.</p></div></header>
      {p.error && <p className="reg-warn" role="alert">{ERRORS[p.error] ?? 'راجع البيانات.'}</p>}

      {open.length > 1 && (
        <nav className="crm-trip-pick" aria-label="الرحلة">
          {open.map((t) => <Link key={t.id} href={link({ trip: t.id })} className={t.id === trip?.id ? 'on' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      {usable.length > 0 && (
        <nav className="crm-trip-pick" aria-label="كوبون">
          <span className="staff-note">كوبون في الرسالة:</span>
          <Link href={link({ trip: trip?.id })} className={!coupon ? 'on' : undefined}>بلا كوبون</Link>
          {usable.map((c) => <Link key={c.id} href={link({ trip: trip?.id, coupon: c.id })} className={c.id === coupon?.id ? 'on' : undefined} dir="ltr">{c.code}</Link>)}
        </nav>
      )}

      <form method="post" action="/admin/do/crm-campaign" className="adm-form" key={`${trip?.id ?? 'none'}-${coupon?.id ?? ''}`}>
        <input type="hidden" name="couponId" value={coupon?.id ?? ''} />
        <input type="hidden" name="segment" value={segment} />
        <input type="hidden" name="tripId" value={trip?.id ?? ''} />
        <label className="f">اسم الإعلان <small>لتعرفه لاحقًا</small><input name="name" type="text" required defaultValue={trip ? `${trip.name} · ${dayMonth(trip.depart_date)}` : 'إعلان عام'} /></label>
        <label className="f">الرسالة <small>اكتب {'{الاسم}'} ليُستبدل باسم كل شخص</small><textarea name="message" rows={7} required maxLength={1200} defaultValue={message} /></label>
        <p className="staff-note">نصيحة: ابدأ بمن تعرفهم (العملاء السابقون)، واترك وقتًا بين الدفعات حتى لا يُقيَّد رقم الحملة.</p>
        <button className="btn" type="submit" disabled={audience === 0}>ابدأ الإرسال</button>
      </form>
    </main>
  )
}
