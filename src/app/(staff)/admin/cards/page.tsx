import Link from 'next/link'
import { PrintButton } from '@/components/PrintButton'
import { cardRows } from '@/lib/admin'
import { qrSvg } from '@/lib/qr'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { logoUrl } from '@/lib/settingsAdmin'
import { getSettings, getTrip, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const PER_SHEET = 4
export const metadata = { title: 'بطاقات المعتمرين' }

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ booking?: string; trip?: string; bookings?: string; place?: string; bus?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const { booking: one, trip: tripId, bookings, place, bus } = await searchParams
  // Room, bus and seat are often decided at the hotel or at boarding: print a box to write them in, or leave them off.
  const hidePlace = place === 'hide'
  const picked = (bookings ?? '').split(',').filter((x) => /^[\w-]{8,64}$/.test(x))
  const bookingId = one ?? picked[0]
  const scoped = bookingId ? await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', bookingId) : null
  const trip = scoped ? await getTrip(db, scoped.trip_id) : await pickTrip(db, qatarDate(new Date()), tripId)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  // The whole trip can be printed one bus at a time, in seat order, so each bus supervisor gets their own stack.
  const busNos = Array.from({ length: trip.buses }, (_, i) => i + 1)
  const busNo = !bookingId && busNos.includes(Number(bus)) ? Number(bus) : undefined
  const [all, settings] = await Promise.all([cardRows(db, { tripId: trip.id, bookingId: scoped && picked.length < 2 ? bookingId : undefined, busNo }), getSettings(db)])
  const cards = picked.length > 1 ? all.filter((c) => picked.includes(c.booking_id)) : all
  // Explicit A4 sheets of four, so a browser or printer that shifts things a little can never mix rows across pages.
  const sheets = Array.from({ length: Math.ceil(cards.length / PER_SHEET) }, (_, i) => cards.slice(i * PER_SHEET, (i + 1) * PER_SHEET))
  const logo = logoUrl(settings) ?? '/icons/icon-192.png'
  // The supervisor's Saudi mobile (settings → contact), printed beside the office number when set.
  const ksa = settings.ksa_supervisor_phone?.trim()
  const query = (over: { place?: string; bus?: number }) => `?${new URLSearchParams({
    ...(one ? { booking: one } : {}), ...(bookings ? { bookings } : {}), ...(tripId ? { trip: tripId } : {}),
    ...(over.bus ? { bus: String(over.bus) } : {}), ...(over.place ? { place: over.place } : {}),
  })}`

  return (
    <main className="cards">
      <div className="roster-tools">
        <Link className="adm-link" href={picked.length > 1 ? '/admin/bookings' : scoped ? `/admin/bookings/${bookingId}` : tripId ? `/admin/bookings?trip=${trip.id}` : '/admin/bookings'}>→ رجوع</Link>
        <PrintButton label="طباعة البطاقات / حفظ PDF" />
        <nav className="chips" aria-label="الغرفة والحافلة على البطاقة">
          <Link className="chip" aria-pressed={!hidePlace} href={query({ bus: busNo })}>خانات للكتابة باليد</Link>
          <Link className="chip" aria-pressed={hidePlace} href={query({ bus: busNo, place: 'hide' })}>بدون غرفة وحافلة</Link>
        </nav>
        {!bookingId && busNos.length > 1 && (
          <nav className="chips" aria-label="الحافلة">
            <Link className="chip" aria-pressed={!busNo} href={query({ place: hidePlace ? 'hide' : undefined })}>كل الحافلات</Link>
            {busNos.map((n) => (
              <Link key={n} className="chip" aria-pressed={busNo === n} href={query({ bus: n, place: hidePlace ? 'hide' : undefined })}>حافلة {n}</Link>
            ))}
          </nav>
        )}
        <span className="reg-hint">{cards.length} بطاقة · {sheets.length} ورقة A4 (4 في كل ورقة). اختر في نافذة الطباعة: الحجم A4 والمقياس 100%.</span>
      </div>
      {cards.length === 0 && <p className="adm-empty">لا توجد بطاقات للطباعة بعد.</p>}
      {sheets.map((sheet, i) => (
        <div key={i} className="card-sheet">
          {sheet.map((c) => (
            <article key={c.pilgrim_id} className="pcard">
              <span className="pcard-hole" aria-hidden="true" />
              <header>
                <img src={logo} alt="" />
                <div><b>حملة سراج الحرمين</b><small>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</small></div>
              </header>
              <div className="pcard-name"><span className="pcard-tag">معتمر</span><b>{c.name_ar}</b><span dir="ltr">{c.name_en}</span></div>
              <div className="pcard-row">
                <div><small>الجنسية</small><b>{c.nationality}</b></div>
                <div><small>الفندق في مكة</small><b>{trip.hotel}</b></div>
              </div>
              {!hidePlace && (
                <div className="pcard-place">
                  <div><small>الغرفة</small>{c.room_no ? <b>{c.room_no}</b> : <i aria-label="تُكتب عند الوصول" />}</div>
                  <div><small>الحافلة</small>{c.bus_no ? <b>{c.bus_no}</b> : <i aria-label="تُكتب يوم السفر" />}</div>
                  <div><small>المقعد</small>{c.seat_no ? <b>{c.seat_no}</b> : <i aria-label="يُكتب عند الركوب" />}</div>
                </div>
              )}
              <div className="pcard-number">
                <div><small>رقم الحجز</small><b dir="ltr">{c.number}</b></div>
                <span className="pcard-qr" dangerouslySetInnerHTML={{ __html: qrSvg(`https://sirajumrah.com/admin/b/${c.pilgrim_id}`) }} />
              </div>
              {ksa ? (
                <footer className="two">
                  <p>إذا وجدت حامل البطاقة فاتصل بنا</p>
                  <div><small>مشرف الحملة في السعودية</small><b dir="ltr">{ksa}</b></div>
                  <div><small>مكتب الحملة في قطر</small><b dir="ltr">{settings.phone}</b></div>
                </footer>
              ) : (
                <footer><small>إذا وجدت حامل البطاقة فاتصل بنا</small><b dir="ltr">{settings.phone}</b></footer>
              )}
            </article>
          ))}
        </div>
      ))}
    </main>
  )
}
