import Link from 'next/link'
import qrcode from 'qrcode-generator'
import { PrintButton } from '@/components/PrintButton'
import { cardRows, roomLabel } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { getSettings, getTrip, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'بطاقات المعتمرين' }

/** A QR code as inline SVG, so it prints sharply at any size. */
function qrSvg(text: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#14402F"')
}

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ booking?: string; trip?: string; bookings?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const { booking: one, trip: tripId, bookings } = await searchParams
  const picked = (bookings ?? '').split(',').filter((x) => /^[\w-]{8,64}$/.test(x))
  const bookingId = one ?? picked[0]
  const scoped = bookingId ? await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', bookingId) : null
  const trip = scoped ? await getTrip(db, scoped.trip_id) : await pickTrip(db, qatarDate(new Date()), tripId)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  const [all, settings] = await Promise.all([cardRows(db, { tripId: trip.id, bookingId: scoped && picked.length < 2 ? bookingId : undefined }), getSettings(db)])
  const cards = picked.length > 1 ? all.filter((c) => picked.includes(c.booking_id)) : all
  const missing = cards.filter((c) => !c.photo_id).length

  return (
    <main className="cards">
      <div className="roster-tools">
        <Link className="adm-link" href={picked.length > 1 ? '/admin/bookings' : scoped ? `/admin/bookings/${bookingId}` : tripId ? `/admin/bookings?trip=${trip.id}` : '/admin/bookings'}>→ رجوع</Link>
        <PrintButton label="طباعة البطاقات / حفظ PDF" />
        <span className="reg-hint">{cards.length} بطاقة · 4 في كل ورقة A4{missing ? ` · ${missing} بدون صورة شخصية` : ''}. راجع الصور قبل الطباعة.</span>
      </div>
      {cards.length === 0 && <p className="adm-empty">لا توجد بطاقات للطباعة بعد.</p>}
      <div className="card-sheet">
        {cards.map((c) => (
          <article key={c.pilgrim_id} className="pcard">
            <header>
              <img src="/icons/icon-192.png" alt="" />
              <div><b>حملة سراج الحرمين</b><small>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</small></div>
            </header>
            <div className={`pcard-photo${c.photo_id ? '' : ' empty'}`}>
              {c.photo_id ? <img src={`/admin/documents/${c.photo_id}`} alt="" /> : <span>الصورة<br />الشخصية</span>}
            </div>
            <div className="pcard-name"><b>{c.name_ar}</b><span dir="ltr">{c.name_en}</span></div>
            <dl>
              <div><dt>الجنسية</dt><dd>{c.nationality}</dd></div>
              <div><dt>الغرفة</dt><dd>{[roomLabel(c.room_type), c.room_no].filter(Boolean).join(' · ') || '—'}</dd></div>
              <div><dt>الفندق في مكة</dt><dd>{trip.hotel}</dd></div>
              <div><dt>الحافلة</dt><dd>{c.bus_no ? `رقم ${c.bus_no}` : '—'}</dd></div>
            </dl>
            <div className="pcard-number">
              <div><small>رقم الحجز</small><b dir="ltr">{c.number}</b></div>
              <span className="pcard-qr" dangerouslySetInnerHTML={{ __html: qrSvg(`https://sirajumrah.com/admin/b/${c.pilgrim_id}`) }} />
            </div>
            <footer>في حال العثور على حامل البطاقة اتصل: <b dir="ltr">{settings.phone}</b></footer>
          </article>
        ))}
      </div>
    </main>
  )
}
