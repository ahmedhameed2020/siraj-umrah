import Link from 'next/link'
import { Countdown } from '@/components/Countdown'
import { getTr } from '@/i18n/server'
import type { Formatters } from '@/i18n/format'
import type { TFunction } from '@/i18n/t'
import type { ScheduleItem, TripDayView } from '@/lib/tripDay'
import { meetingText } from '@/lib/wallet'

const updated = (iso: string | null, fmt: Formatters) => (iso ? fmt.date(iso, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : null)

/** The plan's lines: staff-written (or generated) text, shown as it is. */
function Items({ items }: { items: ScheduleItem[] }) {
  return (
    <ol className="t-items">
      {items.map((i, k) => <li key={k}>{i.time && <time dir="ltr">{i.time}</time>}<span><b>{i.title}</b>{i.note && <small>{i.note}</small>}</span></li>)}
    </ol>
  )
}

/** «الحافلة 2 · مقعد 14» for one rider, or that the bus is set on travel day. */
const busLine = (t: TFunction, r: { bus: number | null; seat: number | null }) =>
  `${r.bus ? t('portal.trip.bus', { no: String(r.bus) }) : t('portal.trip.noBus')}${r.seat ? t('portal.trip.seat', { no: String(r.seat) }) : ''}`

/**
 * The parts of «رحلتي» the home's stage hero does not already say (ADR-010): in the travel days, each person's bus,
 * seat and boarding tick; during the trip, today's plan when staff turned it on. Nothing otherwise, so no line repeats.
 */
function TripDayExtra({ view, t, fmt }: { view: TripDayView; t: TFunction; fmt: Formatters }) {
  const lead = view.riders.find((r) => r.bus) ?? view.riders[0]
  if (view.mode === 'soon' && view.riders.length) {
    const when = updated(lead?.updatedAt ?? null, fmt)
    return (
      <section className="trip-card soon compact" aria-labelledby="trip-h">
        <h2 id="trip-h">{t('portal.trip.seats')}</h2>
        <dl className="t-facts">
          {view.riders.map((r) => (
            <div key={r.name}><dt>{r.name.split(' ')[0]}</dt><dd>
              {busLine(t, r)}
              {r.boarded && <em className="t-on">{t('portal.trip.boarded')}</em>}
            </dd></div>
          ))}
        </dl>
        {when && <p className="t-updated">{t('portal.trip.updated')} {when}</p>}
        {view.plan && <div className="t-actions"><Link className="t-more" href="/portal/trip">{t('portal.labels.plan')}</Link></div>}
      </section>
    )
  }
  if (view.mode === 'during' && view.day.phase === 'during') {
    const back = view.day.day >= view.day.of - 1 && view.riders.some((r) => r.boardedBack)
    if (!view.plan && !back) return null
    return (
      <section className="trip-card during compact" aria-labelledby="trip-h">
        {view.plan && <>
          <h2 id="trip-h">{t('portal.trip.planToday')}</h2>
          {view.today.length ? <Items items={view.today} /> : <p className="t-free">{t('portal.trip.nothingToday')}</p>}
          {view.tomorrow.length > 0 && <><h3>{t('portal.trip.tomorrow')}</h3><Items items={view.tomorrow} /></>}
        </>}
        {back && <p className="t-on">{t('portal.trip.boardedBack')}</p>}
        {view.plan && <div className="t-actions"><Link className="t-more" href="/portal/trip">{t('portal.trip.full')}</Link></div>}
      </section>
    )
  }
  return null
}

/**
 * «رحلتي» in the portal: the bus from two days before through departure day, then the trip's day (and today's plan
 * when staff turned it on). `compact` shows only what the home's stage hero does not (see TripDayExtra).
 */
export async function TripDayCard({ view, meeting, mapUrl, compact }: { view: TripDayView; meeting?: string; mapUrl?: string; compact?: boolean }) {
  const { t, fmt } = await getTr()
  if (compact) return <TripDayExtra view={view} t={t} fmt={fmt} />
  const lead = view.riders.find((r) => r.bus) ?? view.riders[0]
  const tel = lead?.supervisorPhone.replace(/[^\d+]/g, '')
  if (view.mode === 'soon') {
    const time = lead?.time
    const at = time ? `${view.departDate}T${time}:00+03:00` : null
    const day = view.day.phase === 'before' ? (view.day.days === 1 ? 'tomorrow' : 'afterTomorrow') : 'today'
    const when = updated(lead?.updatedAt ?? null, fmt)
    return (
      <section className="trip-card soon" aria-labelledby="trip-h">
        <small>{t(`portal.trip.yourTrip.${day}`)}</small>
        <h2 id="trip-h">{lead?.bus ? t('portal.trip.leavesBus', { no: String(lead.bus) }) : t('portal.trip.leaves')} {time ? <bdi>{t('portal.trip.at', { time })}</bdi> : t('portal.trip.atLater')}</h2>
        {at && <Countdown at={at} />}
        <dl className="t-facts">
          <div><dt>{t('portal.trip.meet')}</dt><dd>{meetingText(meeting, t('portal.labels.meetingDefault'))}{mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer">{t('portal.trip.map')}</a>}</dd></div>
          {view.riders.map((r) => (
            <div key={r.name}><dt>{r.name.split(' ')[0]}</dt><dd>
              {busLine(t, r)}
              {r.boarded && <em className="t-on">{t('portal.trip.boarded')}</em>}
            </dd></div>
          ))}
        </dl>
        {when && <p className="t-updated">{t('portal.trip.updated')} {when}</p>}
        <div className="t-actions">
          {tel && <a className="t-go" href={`tel:${tel}`}>{lead?.supervisor ? t('portal.labels.callSupervisorNamed', { name: lead.supervisor }) : t('portal.labels.callSupervisor')}</a>}
          {view.plan && <Link className="t-more" href="/portal/trip">{t('portal.labels.plan')}</Link>}
        </div>
      </section>
    )
  }
  if (view.mode === 'during' && view.day.phase === 'during') {
    const back = view.day.day >= view.day.of - 1
    return (
      <section className="trip-card during" aria-labelledby="trip-h">
        <small>{t('portal.trip.dayOf', { day: view.day.day, of: view.day.of })}</small>
        {view.plan ? <>
          <h2 id="trip-h">{t('portal.trip.planToday')}</h2>
          {view.today.length ? <Items items={view.today} /> : <p className="t-free">{t('portal.trip.nothingToday')}</p>}
          {view.tomorrow.length > 0 && <><h3>{t('portal.trip.tomorrow')}</h3><Items items={view.tomorrow} /></>}
        </> : <>
          <h2 id="trip-h">{t('portal.trip.accepted')}</h2>
          <p className="t-free">{t('portal.trip.withYou')}</p>
        </>}
        {back && view.riders.some((r) => r.boardedBack) && <p className="t-on">{t('portal.trip.boardedBack')}</p>}
        <div className="t-actions">
          <Link className="t-go" href="/guide/umrah">{t('portal.labels.companion')}</Link>
          {view.plan
            ? <Link className="t-more" href="/portal/trip">{t('portal.trip.full')}</Link>
            : tel && <a className="t-more" href={`tel:${tel}`}>{t('portal.labels.callSupervisor')}</a>}
        </div>
      </section>
    )
  }
  return null
}
