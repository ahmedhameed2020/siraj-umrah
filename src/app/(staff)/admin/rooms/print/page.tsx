import Link from 'next/link'
import { PrintButton } from '@/components/PrintButton'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { CITY_NAMES, ROOM_KIND_NAMES, roomingBoard, type BoardPerson } from '@/lib/rooms'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كشف التسكين' }

export default async function RoomsPrint({ searchParams }: { searchParams: Promise<{ trip?: string; view?: string; hotel?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  const board = await roomingBoard(db, trip.id, q.hotel)
  const buses = q.view === 'buses'
  // The bus list shows each rider's Makkah room, whichever Makkah hotel it is in.
  const makkah = buses ? await Promise.all(board.hotels.filter((h) => h.city === 'makkah').map((h) => roomingBoard(db, trip.id, h.id))) : []
  const several = makkah.length > 1
  const everyone = new Map<string, BoardPerson>()
  const roomOf = new Map<string, string>()
  for (const b of makkah) {
    for (const r of b.rooms) for (const p of r.people) { everyone.set(p.pilgrim_id, p); roomOf.set(p.pilgrim_id, several ? `${r.label} · ${b.hotel?.name}` : r.label) }
    for (const p of b.unplaced) everyone.set(p.pilgrim_id, p)
  }
  const hotel = board.hotel
  return (
    <main className="roster portrait">
      <div className="roster-tools">
        <Link className="adm-link" href={`/admin/rooms?trip=${trip.id}${buses ? '&view=buses' : hotel ? `&hotel=${hotel.id}` : ''}`}>→ التسكين</Link>
        <PrintButton />
        <span className="reg-hint">في نافذة الطباعة اختر «حفظ كملف PDF».</span>
      </div>
      <header className="roster-head">
        <img src="/media/emblem.jpg" alt="" width={64} height={67} />
        <div>
          <h1>حملة سراج الحرمين للعمرة · {buses ? 'كشف الحافلات' : 'كشف التسكين'}</h1>
          <p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)} · {buses ? trip.hotel : hotel ? `${hotel.name} · ${CITY_NAMES[hotel.city]}` : ''} · طُبع <span dir="ltr">{qatarDate(new Date())}</span></p>
        </div>
      </header>
      {!buses && (
        <table>
          <thead><tr><th>الغرفة</th><th>النوع</th><th>العدد</th><th>النزلاء</th></tr></thead>
          <tbody>
            {board.rooms.map((r) => (
              <tr key={r.id}><td dir="ltr">{r.label}</td><td>{ROOM_KIND_NAMES[r.kind]}</td><td>{r.people.length}/{r.capacity}</td><td>{r.people.map((p) => p.name_ar).join(' · ') || '—'}</td></tr>
            ))}
            {board.unplaced.length > 0 && <tr><td>—</td><td>بدون غرفة</td><td>{board.unplaced.length}</td><td>{board.unplaced.map((p) => p.name_ar).join(' · ')}</td></tr>}
          </tbody>
        </table>
      )}
      {buses && board.buses.map((x) => {
        const riders = [...everyone.values()].filter((p) => p.bus_no === x.no)
        return (
          <section key={x.no} className="roster-block">
            <h2>حافلة {x.no} · {x.seats} من {x.capacity} مقعدًا</h2>
            <table>
              <thead><tr><th>م</th><th>الاسم</th><th>رقم الحجز</th><th>الغرفة</th><th>حضر</th></tr></thead>
              <tbody>
                {riders.map((p, i) => <tr key={p.pilgrim_id}><td>{i + 1}</td><td>{p.name_ar}{p.takes_seat ? '' : ' (بدون مقعد)'}</td><td dir="ltr">{p.number}</td><td dir="ltr">{roomOf.get(p.pilgrim_id) ?? '—'}</td><td className="tick" /></tr>)}
                {riders.length === 0 && <tr><td colSpan={5}>لا أحد بعد</td></tr>}
              </tbody>
            </table>
          </section>
        )
      })}
    </main>
  )
}
