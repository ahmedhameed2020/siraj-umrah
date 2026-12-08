import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { getPilgrimBooking } from '@/lib/session'
import { dayOf, tripLength, tripSchedule } from '@/lib/tripDay'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'برنامج الرحلة', robots: { index: false, follow: false } }

/** The signed-in pilgrim's trip, day by day, today marked. */
export default async function TripPlanPage() {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const trip = await db.first<{ id: string; name: string; depart_date: string; return_date: string; visits_madinah: number; show_schedule: number }>(
    'SELECT t.id, t.name, t.depart_date, t.return_date, t.visits_madinah, t.show_schedule FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?', bookingId)
  if (!trip || !trip.show_schedule) redirect('/portal')
  const { items } = await tripSchedule(db, trip.id)
  const now = dayOf(trip, qatarDate(new Date()))
  const today = now.phase === 'during' ? now.day : 0
  const days = Array.from({ length: tripLength(trip) }, (_, k) => k + 1)
  const date = (d: number) => new Date(Date.parse(`${trip.depart_date}T00:00:00Z`) + (d - 1) * 86_400_000).toISOString().slice(0, 10)

  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/portal">حجزي</Link>
      </header>
      <div className="acc-head">
        <h1>برنامج الرحلة</h1>
        <p>{trip.name}. قد يعدّل المشرف المواعيد حسب الطريق والزحام، ونبلغك بأي تغيير.</p>
      </div>
      <main className="page-narrow bare">
        <ol className="plan">
          {days.map((d) => {
            const its = items.filter((i) => i.day === d)
            return (
              <li key={d} className={d === today ? 'today' : d < today ? 'past' : undefined} aria-current={d === today ? 'date' : undefined}>
                <h2><span>اليوم {d}</span><small>{dayMonth(date(d))}{d === today ? ' · اليوم' : ''}</small></h2>
                {its.length ? (
                  <ul>{its.map((i, k) => <li key={k}>{i.time && <time dir="ltr">{i.time}</time>}<span><b>{i.title}</b>{i.note && <small>{i.note}</small>}</span></li>)}</ul>
                ) : <p>يوم في مكة المكرمة، والوقت لك.</p>}
              </li>
            )
          })}
        </ol>
      </main>
    </div>
  )
}
