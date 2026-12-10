import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import { LEG_NAMES } from '@/lib/boarding'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { canSendPush } from '@/lib/push'
import { requireStaff } from '@/lib/session'
import { supervisorDay, type SupervisorRider } from '@/lib/supervisor'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { dayOf } from '@/lib/tripDay'
import { getSettings, qatarDate } from '@/lib/trips'
import { openAlerts } from '@/lib/lost'
import { arCount } from '@/components/inbox/words'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'رحلتي اليوم' }

const telOf = (n?: string | null) => (n ? n.replace(/[^\d+]/g, '') : '')

function Call({ phone, label }: { phone?: string | null; label: string }) {
  const t = telOf(phone)
  if (!t) return null
  return <a className="sv-call" href={`tel:${t}`} aria-label={label}><AdmIcon name="phone" size={20} /></a>
}

function Rider({ r }: { r: SupervisorRider }) {
  const room = [r.makkah_room && `مكة ${r.makkah_room}`, r.madinah_room && `المدينة ${r.madinah_room}`].filter(Boolean).join(' · ')
  return (
    <li className={`sv-rider${r.boarded ? ' on' : ''}`}>
      <span className="sv-seat" aria-label={r.seat_no ? `المقعد ${r.seat_no}` : 'بلا مقعد'}>{r.seat_no ?? '–'}</span>
      <div>
        <b>{r.name_ar}{r.needs_assistance ? <em className="sv-help">يحتاج مساعدة</em> : null}</b>
        <small>{[r.number, room || 'لم يُسكَّن بعد', r.boarded ? 'ركب ✓' : null].filter(Boolean).join(' · ')}</small>
      </div>
      <Call phone={r.phone} label={`اتصل بـ${r.name_ar}`} />
    </li>
  )
}

/** The supervisor's home on the road: one bus, its riders, and the two things done most. */
export default async function SupervisorToday({ searchParams }: { searchParams: Promise<{ trip?: string; bus?: string; sent?: string; failed?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const today = qatarDate(new Date())
  const [trip, trips, settings] = await Promise.all([pickTrip(db, today, q.trip), listTrips(db), getSettings(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">رحلتي اليوم</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>

  const bus = q.bus && Number(q.bus) >= 1 && Number(q.bus) <= trip.buses ? Number(q.bus) : trip.buses === 1 ? 1 : null
  const [d, lost] = await Promise.all([supervisorDay(db, trip.id, bus, today), openAlerts(db, trip.id)])
  const phase = dayOf(trip, today)
  const here = (b: number | null, extra = '') => `/admin/today?trip=${trip.id}${b ? `&bus=${b}` : ''}${extra}`
  const canMiqat = canSendPush(staff.role, 'miqat', trip, today)
  const current = trips.filter((t) => t.return_date >= today).slice(0, 4)
  const hotels = [...new Set(d.riders.flatMap((r) => [r.makkah_hotel, r.madinah_hotel]).filter(Boolean))] as string[]
  const scan = `/admin/boarding?trip=${trip.id}&leg=${d.leg}${bus ? `&bus=${bus}` : ''}`
  const left = d.riders.length - d.boarded
  // The meeting point is stored as text with its map link inside: show the words and a separate map button.
  const url = (settings.meeting_point ?? '').match(/https?:\/\/\S+/)?.[0]
  const meeting = { url, text: (settings.meeting_point ?? '').replace(url ?? '', '').replace(/(الموقع|Location)\s*:?\s*$/u, '').trim().replace(/[.،]$/, '') + (url ? '.' : '') }

  return (
    <main className="adm-main sv">
      <header className="adm-top"><div>
        <h1 className="h">رحلتي اليوم</h1>
        <p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p>
      </div></header>

      {current.length > 1 && (
        <nav className="chips" aria-label="الرحلة">
          {current.map((t) => <Link key={t.id} className="chip" href={`/admin/today?trip=${t.id}`} aria-current={t.id === trip.id ? 'true' : undefined}>{t.name}</Link>)}
        </nav>
      )}

      {lost.length > 0 && (
        <Link className="sv-lost" href="/admin/lost">
          <AdmIcon name="pin" size={22} />
          <span><b>{arCount(lost.length, { one: 'معتمر تائه', two: 'معتمران تائهان', few: 'معتمرين تائهين', many: 'معتمرًا تائهًا' })} في هذه الرحلة</b>
            <small>{lost.map((a) => [a.name, a.bus_no && `حافلة ${a.bus_no}`, a.gate].filter(Boolean).join(' · ')).join('، ')}</small></span>
          <em>افتح البلاغات</em>
        </Link>
      )}

      <p className="sv-phase">
        {phase.phase === 'before' ? (phase.days === 0 ? 'السفر اليوم' : phase.days === 1 ? 'السفر غدًا' : `باقٍ ${phase.days} أيام على السفر`)
          : phase.phase === 'during' ? `اليوم ${phase.day} من ${phase.of}` : 'انتهت الرحلة. حمدًا لله على السلامة'}
      </p>

      {trip.buses > 1 && (
        <nav className="chips sv-buses" aria-label="الحافلة">
          {Array.from({ length: trip.buses }, (_, i) => <Link key={i} className="chip" href={here(i + 1)} aria-current={bus === i + 1 ? 'true' : undefined}>حافلة {i + 1}</Link>)}
          <Link className="chip" href={here(null)} aria-current={bus === null ? 'true' : undefined}>الكل</Link>
        </nav>
      )}

      {q.sent && <p className="adm-ok" role="status">أُرسل التذكير إلى {q.sent} جهازًا{Number(q.failed) ? `، وتعذّر ${q.failed}` : ''}.</p>}
      {q.error === 'none' && <p className="reg-warn" role="alert">لم يفعّل أحد التنبيهات في هذه الرحلة بعد.</p>}
      {q.error === 'scope' && <p className="reg-warn" role="alert">يُرسل التذكير من يومين قبل السفر حتى يوم العودة.</p>}

      <section className="sv-count" aria-label={`ركب ${LEG_NAMES[d.leg]}`}>
        <div>
          <small>{bus ? `حافلة ${bus}` : 'كل الحافلات'} · {LEG_NAMES[d.leg]}</small>
          <b>{d.boarded} <span>من {d.riders.length} ركبوا</span></b>
          <i className="meter"><i style={{ width: `${d.riders.length ? Math.round((d.boarded / d.riders.length) * 100) : 0}%` }} /></i>
        </div>
        <Link className="btn sv-scan" href={scan}><AdmIcon name="scan" size={22} /> امسح البطاقات{left > 0 ? ` · باقٍ ${left}` : ''}</Link>
        {canMiqat && (
          <form method="post" action="/admin/do/push-send">
            <input type="hidden" name="tripId" value={trip.id} />
            <input type="hidden" name="kind" value="miqat" />
            <input type="hidden" name="back" value={here(bus)} />
            <button className="back sv-miqat" type="submit"><AdmIcon name="bell" size={20} /> أرسل تذكير الميقات للمعتمرين</button>
          </form>
        )}
      </section>

      <section className="sv-info" aria-label="بيانات الرحلة">
        {d.bus && (d.bus.depart_time || d.bus.driver_name || d.bus.plate) && (
          <div className="sv-row">
            <AdmIcon name="bus" size={20} />
            <span><b>{d.bus.depart_time ? `تتحرك ${d.bus.depart_time}` : `حافلة ${d.bus.no}`}</b>
              <small>{[d.bus.driver_name && `السائق ${d.bus.driver_name}`, d.bus.plate && `اللوحة ${d.bus.plate}`].filter(Boolean).join(' · ')}</small></span>
            <Call phone={d.bus.driver_phone} label="اتصل بالسائق" />
          </div>
        )}
        {meeting.text && phase.phase === 'before' && (
          <div className="sv-row"><AdmIcon name="route" size={20} /><span><b>مكان التجمع</b><small>{meeting.text}</small>
            {meeting.url && <a className="adm-link" href={meeting.url} target="_blank" rel="noopener noreferrer">افتح الخريطة</a>}</span></div>
        )}
        {hotels.length > 0 && <div className="sv-row"><AdmIcon name="hotel" size={20} /><span><b>{hotels.join(' · ')}</b><small>أرقام الغرف بجانب كل معتمر</small></span></div>}
        {settings.phone && <div className="sv-row"><AdmIcon name="phone" size={20} /><span><b>مكتب الحملة</b><small dir="ltr">{settings.phone}</small></span><Call phone={settings.phone} label="اتصل بمكتب الحملة" /></div>}
      </section>

      {d.needHelp.length > 0 && (
        <section className="sv-list help" aria-labelledby="sv-help-h">
          <h2 id="sv-help-h">يحتاجون مساعدة · {d.needHelp.length}</h2>
          <ul>{d.needHelp.map((r) => (
            <li key={r.pilgrim_id} className="sv-rider">
              <span className="sv-seat">{r.seat_no ?? '–'}</span>
              <div><b>{r.name_ar}</b><small>{r.emergency_name ? `الطوارئ: ${r.emergency_name}` : 'لا رقم طوارئ'}</small></div>
              <Call phone={r.emergency_phone} label={`اتصل بطوارئ ${r.name_ar}`} />
              <Call phone={r.phone} label={`اتصل بـ${r.name_ar}`} />
            </li>
          ))}</ul>
        </section>
      )}

      <section className="sv-list" aria-labelledby="sv-riders-h">
        <h2 id="sv-riders-h">الركاب · {d.riders.length}</h2>
        {d.riders.length === 0
          ? <p className="adm-empty">لا ركاب في {bus ? 'هذه الحافلة' : 'هذه الرحلة'} بعد.</p>
          : <ul>{d.riders.map((r) => <Rider key={r.pilgrim_id} r={r} />)}</ul>}
      </section>
    </main>
  )
}
