import { featureState } from '@/lib/features'
import Link from 'next/link'
import { BatchPassports } from '@/components/BatchPassports'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'قراءة الجوازات' }

/** Many passports at once: read on this computer, reviewed in a table, then booked into the trip. */
export default async function PassportsPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  if (!(await featureState(db)).visaCentre) return <main className="adm-main"><p className="adm-empty">مركز التأشيرات غير مفعّل.</p></main>
  const q = await searchParams
  const today = qatarDate(new Date())
  const [trip, trips] = await Promise.all([pickTrip(db, today, q.trip), listTrips(db)])
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const onTrip = await db.all<{ passport_no: string; nationality: string }>(
    `SELECT p.passport_no, p.nationality FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status NOT IN ('expired', 'cancelled') AND p.passport_no != ''`, trip.id)
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/visa">→ مركز التأشيرات</Link>
      <header className="adm-top"><div><h1 className="h">قراءة الجوازات دفعة واحدة</h1><p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p></div></header>
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin/passports?trip=${t.id}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      <BatchPassports tripId={trip.id} departDate={trip.depart_date} today={today} onTrip={onTrip} />
    </main>
  )
}
