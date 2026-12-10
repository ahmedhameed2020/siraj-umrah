import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dateRange, money } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الرحلات' }
const DONE: Record<string, string> = { created: 'أُضيفت الرحلة.', saved: 'تم حفظ الرحلة.' }

export default async function TripsPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [trips, flash] = await Promise.all([listTrips(db), searchParams])
  const today = qatarDate(new Date())
  const state = (t: (typeof trips)[number]) =>
    t.status === 'draft' ? 'مسودة · لا تظهر في الموقع'
    : t.status === 'closed' ? 'مغلقة'
    : t.return_date < today ? 'انتهت'
    : t.register_until < today ? 'انتهى التسجيل'
    : 'مفتوحة للتسجيل'
  return (
    <main className="adm-main">
      <header className="adm-top">
        <div><h1 className="h">الرحلات</h1><p>الرحلة المفتوحة تظهر في الموقع ويسجّل فيها الناس حتى آخر موعد للتسجيل.</p></div>
        <Link className="btn" href="/admin/trips/new">رحلة جديدة</Link>
      </header>
      {flash.done && DONE[flash.done] && <p className="adm-ok" role="status">{DONE[flash.done]}</p>}
      {trips.length === 0 && <p className="adm-empty">لا توجد رحلات بعد.</p>}
      <ul className="adm-list">
        {trips.map((t) => (
          <li key={t.id}>
            <Link href={`/admin/trips/${t.id}`}>
              <span className="adm-row"><strong>{t.name}</strong><span className={`tag ${t.status === 'open' && t.register_until >= today ? 'paid' : 'expired'}`}>{state(t)}</span></span>
              <span className="adm-row sub">
                <span>{dateRange(t.depart_date, t.return_date)}</span>
                <span>{t.seats_taken} من {t.capacity} مقعدًا</span>
                <b>{money(t.price_no_visa)} / {money(t.price_with_visa)} ريال</b>
              </span>
            </Link>
            {t.status === 'open' && t.register_until >= today && <Link className="trip-ad" href={`/admin/ads?trip=${t.id}`}>إعلان الرحلة</Link>}
          </li>
        ))}
      </ul>
    </main>
  )
}
