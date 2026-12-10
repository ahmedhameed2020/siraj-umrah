import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import { PrintButton } from '@/components/PrintButton'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { CITY_NAMES, ROOM_KIND_NAMES, roomingBoard } from '@/lib/rooms'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'لافتات الغرف' }

/** One sheet per occupied room of a hotel, to stick on its door: number, who sleeps there, and the campaign's number. */
export default async function RoomSigns({ searchParams }: { searchParams: Promise<{ trip?: string; hotel?: string; all?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  const [board, settings] = await Promise.all([roomingBoard(db, trip.id, q.hotel), getSettings(db)])
  const rooms = q.all ? board.rooms : board.rooms.filter((r) => r.people.length > 0)
  const hotel = board.hotel
  return (
    <main className="roster signs">
      <div className="roster-tools">
        <Link className="adm-link" href={`/admin/rooms?trip=${trip.id}${hotel ? `&hotel=${hotel.id}` : ''}`}>→ التسكين</Link>
        <PrintButton />
        <span className="reg-hint">{rooms.length} {rooms.length > 2 && rooms.length < 11 ? 'لافتات' : 'لافتة'}، كل غرفة في ورقة.{!q.all && ' الغرف الفاضية لا تُطبع.'}</span>
      </div>
      {rooms.length === 0 && <p className="adm-empty">لا توجد غرف مسكونة في هذا الفندق بعد.</p>}
      {rooms.map((r) => (
        <section key={r.id} className="sign">
          <header>
            <img src="/media/emblem.jpg" alt="" width={70} height={73} />
            <div><b>حملة سراج الحرمين للعمرة</b><span>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</span></div>
          </header>
          <div className="sign-no"><small>غرفة</small><b dir="ltr">{r.label}</b><span>{ROOM_KIND_NAMES[r.kind]}{hotel ? ` · ${hotel.name} · ${CITY_NAMES[hotel.city]}` : ''}</span></div>
          <ol className="sign-names">
            {r.people.map((p) => (
              <li key={p.pilgrim_id}><i className={`${p.gender}${p.child ? ' child' : ''}`}><AdmIcon name={p.child ? 'child' : p.gender === 'male' ? 'man' : 'woman'} size={30} /></i><span>{p.name_ar}</span></li>
            ))}
          </ol>
          <footer>للتواصل مع مشرف الحملة: <b dir="ltr">{settings.phone}</b></footer>
        </section>
      ))}
    </main>
  )
}
