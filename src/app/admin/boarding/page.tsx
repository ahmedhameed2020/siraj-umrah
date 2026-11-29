import Link from 'next/link'
import { BoardingScanner } from '@/components/BoardingScanner'
import { LEGS, LEG_NAMES, boardingList, type Leg } from '@/lib/boarding'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تحضير الركاب' }

export default async function BoardingPage({ searchParams }: { searchParams: Promise<{ trip?: string; leg?: string; bus?: string; p?: string; done?: string }> }) {
  const db = await getDb()
  // Every role may take attendance: the trip supervisor is the one on the bus.
  await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">تحضير الركاب</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const leg: Leg = LEGS.includes(q.leg as Leg) ? (q.leg as Leg) : 'go'
  const bus = q.bus && Number(q.bus) >= 1 && Number(q.bus) <= trip.buses ? Number(q.bus) : null
  const everyone = await boardingList(db, trip.id, leg)
  const list = bus ? everyone.filter((p) => p.bus_no === bus) : everyone
  const boarded = list.filter((p) => p.boarded).length
  const here = (o: { leg?: Leg; bus?: number | null }) => `/admin/boarding?${new URLSearchParams({ trip: trip.id, leg: o.leg ?? leg, ...((o.bus === undefined ? bus : o.bus) ? { bus: String(o.bus === undefined ? bus : o.bus) } : {}) })}`
  const scanned = q.p ? everyone.find((p) => p.pilgrim_id === q.p) : undefined
  const Hidden = () => <><input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="leg" value={leg} /><input type="hidden" name="back" value={here({})} /></>

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href={`/admin/rooms?trip=${trip.id}&view=buses`}>→ التسكين</Link>
      <header className="adm-top"><div><h1 className="h">تحضير الركاب</h1><p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p></div></header>
      <nav className="adm-seg" aria-label="الاتجاه">
        {LEGS.map((l) => <Link key={l} href={here({ leg: l })} replace scroll={false} aria-current={l === leg ? 'page' : undefined}>{LEG_NAMES[l]}</Link>)}
      </nav>
      {trip.buses > 1 && (
        <nav className="chips" aria-label="الحافلة">
          <Link className="chip" href={here({ bus: null })} aria-current={bus === null ? 'true' : undefined}>كل الحافلات</Link>
          {Array.from({ length: trip.buses }, (_, i) => <Link key={i} className="chip" href={here({ bus: i + 1 })} aria-current={bus === i + 1 ? 'true' : undefined}>حافلة {i + 1}</Link>)}
        </nav>
      )}

      <section className="adm-summary board-count">
        <div className="seats">
          <small>ركب {bus ? `حافلة ${bus}` : 'الحافلات'} · {LEG_NAMES[leg]}</small>
          <b>{boarded} <span>من {list.length}</span></b>
          <i className="meter"><i style={{ width: `${list.length ? Math.round((boarded / list.length) * 100) : 0}%` }} /></i>
        </div>
        <p className="reg-hint">{list.length - boarded === 0 && list.length > 0 ? 'اكتمل العدد. توكّلوا على الله.' : `باقٍ ${list.length - boarded}`}</p>
      </section>

      {scanned && (
        <form method="post" action="/admin/do/board" className={`scan-result ${scanned.boarded ? 'warn' : 'ok'} as-form`}>
          <Hidden /><input type="hidden" name="pilgrimId" value={scanned.pilgrim_id} />
          <b>{scanned.name_ar}</b>
          <span>{scanned.bus_no ? `حافلة ${scanned.bus_no}` : 'بدون حافلة'} · {scanned.boarded ? 'سُجّل حضوره من قبل' : 'لم يُسجَّل بعد'}</span>
          {!scanned.boarded && <button className="btn" type="submit">سجِّل حضوره</button>}
        </form>
      )}
      {q.p && !scanned && <p className="scan-result bad"><b>ليس في هذه الرحلة</b><span>البطاقة لا تخص معتمرًا مسافرًا في هذه الرحلة.</span></p>}

      <BoardingScanner tripId={trip.id} leg={leg} bus={bus} />

      {list.length === 0 && <p className="adm-empty">{bus ? 'لا أحد على هذه الحافلة بعد. وزِّع الحافلات من «التسكين».' : 'لا يوجد مسافرون في هذه الرحلة بعد.'}</p>}
      <ul className="board-list">
        {list.map((p) => (
          <li key={p.pilgrim_id} className={p.boarded ? 'in' : undefined}>
            <form method="post" action={p.boarded ? '/admin/do/board-undo' : '/admin/do/board'}>
              <Hidden /><input type="hidden" name="pilgrimId" value={p.pilgrim_id} />
              <button type="submit" aria-label={p.boarded ? `إلغاء حضور ${p.name_ar}` : `تسجيل حضور ${p.name_ar}`}>
                <i aria-hidden="true">{p.boarded ? '✓' : ''}</i>
                <span><b>{p.name_ar}</b><small><span dir="ltr">{p.number}</span>{!bus && ` · ${p.bus_no ? `حافلة ${p.bus_no}` : 'بدون حافلة'}`}</small></span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </main>
  )
}
