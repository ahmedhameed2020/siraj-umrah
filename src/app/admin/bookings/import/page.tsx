import { ImportList } from '@/components/ImportList'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'استيراد قائمة' }

/** Staff turn a list the office already keeps (Word, Excel or pasted) into bookings, one per person. */
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const today = qatarDate(new Date())
  const [all, params] = await Promise.all([listTrips(db), searchParams])
  const trips = all.filter((t) => t.return_date >= today)
    .map((t) => ({ id: t.id, name: t.name, dates: dateRange(t.depart_date, t.return_date), seatsLeft: Math.max(0, t.capacity - t.seats_taken) }))
  return (
    <main className="adm-main import" data-title="استيراد قائمة">
      <a className="adm-link adm-back" href={`/admin/bookings${params.trip ? `?trip=${params.trip}` : ''}`}>→ المسجلون</a>
      <header className="adm-top"><div><h1 className="h">استيراد قائمة معتمرين</h1><p className="adm-sub">كل شخص في القائمة يصير حجزًا مستقلًا بانتظار الدفع. الناقص يُحفظ ويُكمَّل بعدين.</p></div></header>
      {trips.length ? <ImportList trips={trips} initialTrip={params.trip} today={today} /> : <p className="adm-empty">لا توجد رحلة قادمة. أضف رحلة من «الرحلات» أولًا.</p>}
    </main>
  )
}
