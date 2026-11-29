import Link from 'next/link'
import { listBookings, serviceLabel, statusLabel, tripStats, type BookingStatus } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, money } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { getOpenTrip } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const FILTERS: { key: BookingStatus | ''; label: string }[] = [
  { key: '', label: 'الكل' }, { key: 'pending', label: 'بانتظار الدفع' }, { key: 'paid', label: 'مدفوع' }, { key: 'cancelled', label: 'ملغي' }, { key: 'expired', label: 'انتهت المهلة' },
]

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; done?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const trip = await getOpenTrip(db)
  const params = await searchParams
  const status = FILTERS.find((f) => f.key && f.key === params.status)?.key as BookingStatus | undefined
  const q = (params.q ?? '').trim()
  const link = (s: string) => `/admin?${new URLSearchParams({ ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`

  return (
    <main className="adm-main">
      <header className="adm-top">
        <div>
          <h1 className="h">المسجلون</h1>
          <p>{trip ? `${trip.name} · ${dateRange(trip.depart_date, trip.return_date)}` : 'لا توجد رحلة مفتوحة'}</p>
        </div>
        <nav className="adm-nav">
          {staff.role === 'admin' && <Link className="adm-link" href="/admin/staff">الموظفون</Link>}
          <Link className="adm-link" href="/admin/password">كلمة المرور</Link>
          <form method="post" action="/admin/do/logout"><button className="adm-link" type="submit">خروج ({staff.name})</button></form>
        </nav>
      </header>
      {params.done === 'password' && <p className="adm-ok" role="status">تم تغيير كلمة المرور.</p>}
      {trip && <Trip tripId={trip.id} seats={capacity(trip)} q={q} status={status} link={link} />}
    </main>
  )
}

async function Trip({ tripId, seats, q, status, link }: { tripId: string; seats: number; q: string; status?: BookingStatus; link: (s: string) => string }) {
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
          {status && <input type="hidden" name="status" value={status} />}
          <input type="search" name="q" defaultValue={q} placeholder="ابحث بالاسم أو الجوال أو الجواز أو رقم الحجز" aria-label="بحث" />
          <button className="back" type="submit">بحث</button>
        </form>
        <a className="btn" href="/admin/export">تصدير Excel</a>
        <Link className="back" href="/admin/print">كشف PDF</Link>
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
                <span className={`tag ${b.status}`}>{statusLabel(b.status)}</span>
              </span>
              <span className="adm-row sub">
                <span dir="ltr">{b.number}</span>
                <span>{serviceLabel(b.service)} · {b.people_count > 1 ? `${b.people_count} أفراد` : 'فرد'}</span>
                <b>{b.amount != null ? `${money(b.amount)} ريال` : 'السعر لم يُحدَّد'}</b>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
