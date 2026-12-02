import Link from 'next/link'
import { genderLabel } from '@/lib/format'
import { PrintButton } from '@/components/PrintButton'
import { busManifest, busesView } from '@/lib/buses'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كشف المنفذ' }

/** The list handed in at the Abu Samra crossing, one page per bus. Staff only: it carries passport numbers. */
export default async function Manifest({ searchParams }: { searchParams: Promise<{ trip?: string; bus?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  const [buses, settings] = await Promise.all([busesView(db, trip.id), getSettings(db)])
  const chosen = q.bus ? buses.filter((b) => b.no === Number(q.bus)) : buses.filter((b) => b.riders.length > 0)
  const lists = await Promise.all(chosen.map(async (b) => ({ bus: b, rows: await busManifest(db, trip.id, b.no) })))
  const license = settings.license_no && !settings.license_no.includes('[') ? settings.license_no : ''
  return (
    <main className="roster manifest">
      <div className="roster-tools">
        <Link className="adm-link" href={`/admin/rooms?trip=${trip.id}&view=buses`}>→ الحافلات</Link>
        <PrintButton />
        <span className="reg-hint">كل حافلة في صفحة. في نافذة الطباعة اختر الاتجاه «أفقي».</span>
      </div>
      {lists.length === 0 && <p className="adm-empty">لا يوجد ركاب على الحافلات بعد.</p>}
      {lists.map(({ bus, rows }) => (
        <section key={bus.no} className="manifest-page">
          <header className="roster-head">
            <img src="/media/emblem.jpg" alt="" width={56} height={58} />
            <div>
              <h1>حملة سراج الحرمين للعمرة · كشف ركاب الحافلة {bus.no}</h1>
              <p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}{license ? ` · رقم القيد لدى وزارة الأوقاف ${license}` : ''}</p>
            </div>
          </header>
          <dl className="manifest-facts">
            <div><dt>رقم اللوحة</dt><dd dir="ltr">{bus.plate || '—'}</dd></div>
            <div><dt>السائق</dt><dd>{bus.driver_name || '—'} <span dir="ltr">{bus.driver_phone}</span></dd></div>
            <div><dt>المشرف</dt><dd>{bus.supervisor_name || '—'} <span dir="ltr">{bus.supervisor_phone}</span></dd></div>
            <div><dt>التحرك</dt><dd>{dayLabel(trip.depart_date)}{bus.depart_time ? ` · ${bus.depart_time}` : ''}</dd></div>
            <div><dt>العدد</dt><dd>{rows.length} راكبًا · رجال {bus.counts.men} · نساء {bus.counts.women} · أطفال {bus.counts.children}</dd></div>
          </dl>
          <table>
            <thead>
              <tr><th>م</th><th>المقعد</th><th>الاسم كما في الجواز</th><th>الاسم</th><th>الجنس</th><th>الجنسية</th><th>تاريخ الميلاد</th><th>رقم الجواز</th><th>انتهاء الجواز</th><th>الجوال</th><th>رقم الحجز</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.pilgrim_id}>
                  <td>{i + 1}</td><td>{r.seat_no ?? '—'}</td><td dir="ltr">{r.name_en.toUpperCase()}</td><td>{r.name_ar}</td><td>{genderLabel(r.gender)}</td>
                  <td>{r.nationality}</td><td dir="ltr">{r.birth_date}</td><td dir="ltr">{r.passport_no}</td><td dir="ltr">{r.passport_expiry}</td><td dir="ltr">{r.phone}</td><td dir="ltr">{r.number}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <footer className="manifest-sign"><span>توقيع مشرف الحافلة: ....................</span><span>ختم الحملة</span><span>طُبع <span dir="ltr">{qatarDate(new Date())}</span></span></footer>
        </section>
      ))}
    </main>
  )
}
