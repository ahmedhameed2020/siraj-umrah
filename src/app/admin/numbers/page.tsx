import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dateRange, money } from '@/lib/format'
import { moneyBoard, type TripNumbers } from '@/lib/metrics'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'
import { discountTotals } from '@/lib/discounts'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الأرقام' }

const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0)

function Bar({ value, label }: { value: number; label: string }) {
  return <span className="num-bar" role="img" aria-label={`${label} ${value}%`}><i style={{ width: `${value}%` }} /></span>
}

type Off = { kind: 'group' | 'coupon'; code: string | null; bookings: number; total: number }

function TripCard({ t, today, off }: { t: TripNumbers; today: string; off: Off[] }) {
  const expected = t.collected + t.due
  const phase = t.return_date < today ? 'انتهت' : t.depart_date <= today ? 'جارية الآن' : null
  return (
    <li className="num-trip">
      <header>
        <h2><Link href={`/admin/bookings?trip=${t.id}`}>{t.name}</Link></h2>
        <small>{dateRange(t.depart_date, t.return_date)}{phase ? ` · ${phase}` : ''}</small>
      </header>
      <dl>
        <div>
          <dt>المقاعد</dt>
          <dd><b>{t.seatsTaken}</b> من {t.capacity}</dd>
          <Bar value={pct(t.seatsTaken, t.capacity)} label="امتلاء المقاعد" />
        </div>
        <div>
          <dt>الحجوزات</dt>
          <dd><b>{t.bookings}</b> · {t.people} معتمرًا</dd>
          <small>{t.paidBookings} مكتمل الدفع · {t.unpaidBookings} لم يكتمل</small>
        </div>
        <div>
          <dt>المحصَّل</dt>
          <dd><b>{money(t.collected)}</b> ر.ق</dd>
          <Bar value={pct(t.collected, expected)} label="نسبة التحصيل" />
        </div>
        <div className={t.due > 0 ? 'owed' : undefined}>
          <dt>المتبقي على المعتمرين</dt>
          <dd><b>{money(t.due)}</b> ر.ق</dd>
          {t.due > 0 && <Link className="adm-link" href={`/admin?trip=${t.id}#t-unpaid`}>من لم يكتمل دفعهم</Link>}
        </div>
        {off.length > 0 && (
          <div className="num-off">
            <dt>الخصومات</dt>
            <dd><b>{money(off.reduce((n, o) => n + o.total, 0))}</b> ر.ق</dd>
            <small>{off.map((o) => `${o.kind === 'group' ? 'المجموعات' : o.code}: ${money(o.total)} (${o.bookings} حجز)`).join(' · ')}</small>
          </div>
        )}
      </dl>
    </li>
  )
}

/** The owner's numbers: every current trip's seats, bookings and money side by side. */
export default async function NumbersPage() {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const today = qatarDate(new Date())
  const [{ trips, totals }, offs] = await Promise.all([moneyBoard(db, today), discountTotals(db)])

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div>
        <h1 className="h">الأرقام</h1>
        <p>الرحلات القادمة والجارية والمنتهية حديثًا. المبالغ بعد خصم المسترد، ولا تظهر إلا لك.</p>
      </div></header>

      {trips.length === 0 ? <p className="adm-empty">لا توجد رحلات منشورة بعد.</p> : <>
        <section className="num-total" aria-label="المجموع">
          <div><small>المحصَّل</small><b>{money(totals.collected)}</b><span>ر.ق</span></div>
          <div className={totals.due > 0 ? 'owed' : undefined}><small>المتبقي</small><b>{money(totals.due)}</b><span>ر.ق</span></div>
          <div><small>الحجوزات</small><b>{totals.bookings}</b><span>{totals.people} معتمرًا</span></div>
          <div><small>المقاعد</small><b>{totals.seatsTaken}</b><span>من {totals.capacity}</span></div>
        </section>
        <ul className="num-trips">{trips.map((t) => <TripCard key={t.id} t={t} today={today} off={offs.filter((o) => o.trip_id === t.id)} />)}</ul>
      </>}
    </main>
  )
}
