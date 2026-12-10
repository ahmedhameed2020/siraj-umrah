import Link from 'next/link'
import { BoardingScanner } from '@/components/BoardingScanner'
import { DeviceMarks } from '@/components/DeviceMarks'
import { deviceStatus } from '@/lib/device'
import { ListSearch } from '@/components/ListSearch'
import { PageHead } from '@/components/form/Form'
import { LEGS, LEG_NAMES, boardingList, type Leg } from '@/lib/boarding'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تحضير الركاب' }

export default async function BoardingPage({ searchParams }: { searchParams: Promise<{ trip?: string; leg?: string; bus?: string; p?: string; done?: string; show?: string }> }) {
  const db = await getDb()
  // Every role may take attendance: the trip supervisor is the one on the bus.
  await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">تحضير الركاب</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const leg: Leg = LEGS.includes(q.leg as Leg) ? (q.leg as Leg) : 'go'
  const bus = q.bus && Number(q.bus) >= 1 && Number(q.bus) <= trip.buses ? Number(q.bus) : null
  const everyone = await boardingList(db, trip.id, leg)
  const devices = await deviceStatus(db, everyone.map((p) => p.booking_id))
  const list = bus ? everyone.filter((p) => p.bus_no === bus) : everyone
  const boarded = list.filter((p) => p.boarded).length
  const show = q.show === 'in' || q.show === 'all' ? q.show : 'left'
  const here = (o: { leg?: Leg; bus?: number | null; show?: string }) => `/admin/boarding?${new URLSearchParams({ trip: trip.id, leg: o.leg ?? leg, ...((o.bus === undefined ? bus : o.bus) ? { bus: String(o.bus === undefined ? bus : o.bus) } : {}), ...((o.show ?? show) !== 'left' ? { show: o.show ?? show } : {}) })}`
  const shown = list.filter((p) => show === 'all' || (show === 'in' ? p.boarded : !p.boarded))
  // Families stay together: one group per booking, in the order of the list.
  const groups: { booking: string; number: string; people: typeof shown }[] = []
  for (const p of shown) {
    const g = groups.find((x) => x.booking === p.booking_id)
    if (g) g.people.push(p); else groups.push({ booking: p.booking_id, number: p.number, people: [p] })
  }
  const pct = list.length ? Math.round((boarded / list.length) * 100) : 0
  const scanned = q.p ? everyone.find((p) => p.pilgrim_id === q.p) : undefined
  const Hidden = () => <><input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="leg" value={leg} /><input type="hidden" name="back" value={here({})} /></>

  return (
    <main className="adm-main board-page">
      <PageHead back={{ href: `/admin/rooms?trip=${trip.id}&view=buses`, label: 'التسكين' }} title="تحضير الركاب" sub={`${trip.name} · ${dateRange(trip.depart_date, trip.return_date)}`} />

      <div className="board-controls">
        <nav className="fx-seg board-legs" aria-label="الاتجاه">
          {LEGS.map((l) => <Link key={l} href={here({ leg: l })} replace scroll={false} aria-current={l === leg ? 'page' : undefined} className={l === leg ? 'on' : undefined}>{LEG_NAMES[l]}</Link>)}
        </nav>
        {trip.buses > 1 && (
          <nav className="board-buses" aria-label="الحافلة">
            <Link href={here({ bus: null })} aria-current={bus === null ? 'page' : undefined}>الكل</Link>
            {Array.from({ length: trip.buses }, (_, i) => <Link key={i} href={here({ bus: i + 1 })} aria-current={bus === i + 1 ? 'page' : undefined}>حافلة {i + 1}</Link>)}
          </nav>
        )}
      </div>

      <section className="board-progress" aria-label="العدد">
        <div className="board-ring" style={{ ['--p' as string]: `${pct}` }} role="img" aria-label={`ركب ${boarded} من ${list.length}`}>
          <b>{boarded}</b><small>من {list.length}</small>
        </div>
        <div>
          <p className="board-progress-title">{list.length > 0 && boarded === list.length ? 'اكتمل العدد. توكّلوا على الله.' : (() => { const n = list.length - boarded; return n === 1 ? 'باقٍ راكب واحد' : n === 2 ? 'باقٍ راكبان' : n <= 10 ? `باقٍ ${n} ركاب` : `باقٍ ${n} راكبًا` })()}</p>
          <p className="fx-hint">{bus ? `حافلة ${bus}` : 'كل الحافلات'} · {LEG_NAMES[leg]}</p>
          {(() => { const ids = [...new Set(list.map((p) => p.booking_id))]; const missing = ids.filter((id) => { const d = devices.get(id); return !d?.app || !d?.push }).length; return ids.length > 0 && <p className="fx-hint">{missing === 0 ? 'كل الحجوزات ثبّتت التطبيق وفعّلت التذكيرات' : `ينقصهم التطبيق أو التذكيرات: ${missing} من ${ids.length} حجوزات`}</p> })()}
        </div>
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

      <div className="board-filter">
        <nav className="fx-tabs" aria-label="عرض">
          <Link href={here({ show: 'left' })} replace scroll={false} aria-current={show === 'left' ? 'page' : undefined}>لم يركبوا<small>{list.length - boarded}</small></Link>
          <Link href={here({ show: 'in' })} replace scroll={false} aria-current={show === 'in' ? 'page' : undefined}>ركبوا<small>{boarded}</small></Link>
          <Link href={here({ show: 'all' })} replace scroll={false} aria-current={show === 'all' ? 'page' : undefined}>الكل<small>{list.length}</small></Link>
        </nav>
        {list.length > 6 && <ListSearch target="#board-list" />}
      </div>

      {list.length === 0 && <p className="adm-empty">{bus ? 'لا أحد على هذه الحافلة بعد. وزِّع الحافلات من «التسكين».' : 'لا يوجد مسافرون في هذه الرحلة بعد.'}</p>}
      {list.length > 0 && shown.length === 0 && <p className="adm-empty">{show === 'left' ? 'ركب الجميع، الحمد لله.' : 'لم يركب أحد بعد.'}</p>}
      <div id="board-list" className="board-groups">
        {groups.map((g) => (
          <section key={g.booking} className="board-group" data-group>
            {g.people.length > 1 && <h3><span dir="ltr">{g.number}</span> · {g.people.length} أفراد · <DeviceMarks status={devices.get(g.booking)} /></h3>}
            <ul className="board-list">
              {g.people.map((p) => (
                <li key={p.pilgrim_id} className={p.boarded ? 'in' : undefined} data-search={`${p.name_ar} ${p.number}`}>
                  <form method="post" action={p.boarded ? '/admin/do/board-undo' : '/admin/do/board'}>
                    <Hidden /><input type="hidden" name="pilgrimId" value={p.pilgrim_id} />
                    <button type="submit" aria-label={p.boarded ? `إلغاء حضور ${p.name_ar}` : `تسجيل حضور ${p.name_ar}`}>
                      <i aria-hidden="true">{p.boarded ? '✓' : ''}</i>
                      <span><b>{p.name_ar}</b><small>{g.people.length === 1 && <><span dir="ltr">{p.number}</span>{!bus && ' · '}</>}{!bus && (p.bus_no ? `حافلة ${p.bus_no}` : 'بدون حافلة')}{g.people.length === 1 && <> · <DeviceMarks status={devices.get(g.booking)} /></>}</small></span>
                      <em>{p.boarded ? 'ركب' : 'سجّل'}</em>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  )
}
