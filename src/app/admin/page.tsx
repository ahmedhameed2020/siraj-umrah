import Link from 'next/link'
import { listBookings, serviceLabel, statusLabel, tripStats, type BookingStatus } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth, money } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { unreadNotifications } from '@/lib/notifications'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const FILTERS: { key: BookingStatus | ''; label: string }[] = [
  { key: '', label: 'الكل' }, { key: 'pending', label: 'بانتظار الدفع' }, { key: 'paid', label: 'مدفوع' }, { key: 'cancelled', label: 'ملغي' }, { key: 'expired', label: 'انتهت المهلة' },
]

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; done?: string; error?: string; trip?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const params = await searchParams
  const [trip, trips, unread] = await Promise.all([pickTrip(db, qatarDate(new Date()), params.trip), listTrips(db), unreadNotifications(db, staff.id)])
  // Only a trip other than the default one is carried in links.
  const tripParam: Record<string, string> = trip && params.trip === trip.id ? { trip: trip.id } : {}
  const status = FILTERS.find((f) => f.key && f.key === params.status)?.key as BookingStatus | undefined
  const q = (params.q ?? '').trim()
  const link = (s: string) => `/admin?${new URLSearchParams({ ...tripParam, ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`

  return (
    <main className="adm-main">
      <header className="adm-top">
        <div>
          <h1 className="h">المسجلون</h1>
          <p>{trip ? `${trip.name} · ${dateRange(trip.depart_date, trip.return_date)}` : 'لا توجد رحلات بعد'}</p>
        </div>
        <nav className="adm-nav">
          <Link className="adm-link" href="/admin/notifications">الإشعارات{unread > 0 && <span className="badge">{unread}</span>}</Link>
          {staff.role === 'admin' && <Link className="adm-link" href="/admin/trips">الرحلات</Link>}
          {staff.role === 'admin' && <Link className="adm-link" href="/admin/messages">الرسائل</Link>}
          {staff.role === 'admin' && <Link className="adm-link" href="/admin/staff">الموظفون</Link>}
          <Link className="adm-link" href="/admin/password">كلمة المرور</Link>
          <form method="post" action="/admin/do/logout"><button className="adm-link" type="submit">خروج ({staff.name})</button></form>
        </nav>
      </header>
      {params.done === 'password' && <p className="adm-ok" role="status">تم تغيير كلمة المرور.</p>}
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {trips.map((t) => <Link key={t.id} href={`/admin?trip=${t.id}`} className="chip" aria-current={t.id === trip?.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      {!trip && staff.role === 'admin' && <p className="adm-empty">ابدأ بإضافة رحلة من <Link href="/admin/trips/new">هنا</Link>.</p>}
      {trip && <Trip tripId={trip.id} seats={capacity(trip)} q={q} status={status} link={link} tripQuery={'trip' in tripParam ? `?trip=${trip.id}` : ''} />}
    </main>
  )
}

async function Trip({ tripId, seats, q, status, link, tripQuery }: { tripId: string; seats: number; q: string; status?: BookingStatus; link: (s: string) => string; tripQuery: string }) {
  const db = await getDb()
  const [stats, rows] = await Promise.all([tripStats(db, tripId), listBookings(db, tripId, { q, status })])
  return (
    <>
      <div className="adm-stats">
        <div><small>المقاعد المحجوزة</small><b>{stats.seats} <span>من {seats}</span></b></div>
        <div><small>دفعوا</small><b>{stats.paid} <span>حجز</span></b></div>
        <div><small>بانتظار الدفع</small><b>{stats.waiting} <span>حجز</span></b></div>
        <div><small>المحصَّل</small><b>{money(stats.collected)} <span>ريال</span></b></div>
        <div><small>المنتظَر تحصيله</small><b>{money(stats.due)} <span>ريال</span></b></div>
      </div>
      <div className="adm-tools">
        <form className="adm-search" action="/admin">
          {tripQuery && <input type="hidden" name="trip" value={tripId} />}
          {status && <input type="hidden" name="status" value={status} />}
          <input type="search" name="q" defaultValue={q} placeholder="ابحث بالاسم أو الجوال أو الجواز أو رقم الحجز" aria-label="بحث" />
          <button className="back" type="submit">بحث</button>
        </form>
        <a className="btn" href={`/admin/export${tripQuery}`}>تصدير Excel</a>
        <Link className="back" href={`/admin/print${tripQuery}`}>كشف PDF</Link>
        <Link className="back" href={`/admin/cards${tripQuery}`}>بطاقات المعتمرين</Link>
      </div>
      <nav className="chips" aria-label="تصفية">
        {FILTERS.map((f) => <Link key={f.key} href={link(f.key)} className="chip" aria-current={(status ?? '') === f.key ? 'true' : undefined}>{f.label}</Link>)}
      </nav>
      {rows.length === 0 && <p className="adm-empty">{q || status ? 'لا توجد نتائج بهذا البحث.' : 'لم يسجّل أحد بعد. ستظهر الحجوزات هنا فور وصولها.'}</p>}
      <ul className="adm-list">
        {rows.map((b) => (
          <li key={b.id}>
            <Link href={`/admin/bookings/${b.id}`}>
              <span className="adm-row">
                <strong>{b.lead_name}</strong>
                <span className={`tag ${b.status}`}>{b.status === 'pending' && b.paid > 0 ? 'دفع عربونًا' : statusLabel(b.status)}</span>
              </span>
              <span className="adm-row sub">
                <span dir="ltr">{b.number}</span>
                <span>{serviceLabel(b.service)} · {b.people_count > 1 ? `${b.people_count} أفراد` : 'فرد'}</span>
                <b>{b.amount == null ? 'السعر لم يُحدَّد' : b.paid > 0 && b.paid < b.amount ? `دفع ${money(b.paid)} من ${money(b.amount)}` : `${money(b.amount)} ريال`}</b>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
