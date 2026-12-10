import Link from 'next/link'
import { Countdown } from '@/components/Countdown'
import type { ScheduleItem, TripDayView } from '@/lib/tripDay'
import { meetingText } from '@/lib/wallet'

const updated = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('ar-QA-u-nu-latn', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })
  : null

function Items({ items }: { items: ScheduleItem[] }) {
  return (
    <ol className="t-items">
      {items.map((i, k) => <li key={k}>{i.time && <time dir="ltr">{i.time}</time>}<span><b>{i.title}</b>{i.note && <small>{i.note}</small>}</span></li>)}
    </ol>
  )
}

const WORDS = {
  seats: 'مقاعدكم', plan: 'برنامج اليوم', tomorrow: 'غدًا', free: 'لا شيء مجدول اليوم. الوقت لك في الحرم.', full: 'البرنامج كاملًا', planLink: 'برنامج الرحلة',
  bus: (n: number) => `الحافلة ${n}`, noBus: 'الحافلة تُحدد يوم السفر', seat: (n: number) => ` · مقعد ${n}`,
  boarded: 'سجّل المشرف صعودك ✓', boardedBack: 'سجّل المشرف صعودك في رحلة العودة ✓', updated: 'آخر تحديث لبيانات الحافلة:',
}

/**
 * The parts of «رحلتي» the home's stage hero does not already say (ADR-010): in the travel days, each person's bus,
 * seat and boarding tick; during the trip, today's plan when staff turned it on. Nothing otherwise, so no line repeats.
 */
function TripDayExtra({ view }: { view: TripDayView }) {
  const lead = view.riders.find((r) => r.bus) ?? view.riders[0]
  if (view.mode === 'soon' && view.riders.length) {
    return (
      <section className="trip-card soon compact" aria-labelledby="trip-h">
        <h2 id="trip-h">{WORDS.seats}</h2>
        <dl className="t-facts">
          {view.riders.map((r) => (
            <div key={r.name}><dt>{r.name.split(' ')[0]}</dt><dd>
              {r.bus ? WORDS.bus(r.bus) : WORDS.noBus}{r.seat ? WORDS.seat(r.seat) : ''}
              {r.boarded && <em className="t-on">{WORDS.boarded}</em>}
            </dd></div>
          ))}
        </dl>
        {updated(lead?.updatedAt ?? null) && <p className="t-updated">{WORDS.updated} {updated(lead!.updatedAt)}</p>}
        {view.plan && <div className="t-actions"><Link className="t-more" href="/portal/trip">{WORDS.planLink}</Link></div>}
      </section>
    )
  }
  if (view.mode === 'during' && view.day.phase === 'during') {
    const back = view.day.day >= view.day.of - 1 && view.riders.some((r) => r.boardedBack)
    if (!view.plan && !back) return null
    return (
      <section className="trip-card during compact" aria-labelledby="trip-h">
        {view.plan && <>
          <h2 id="trip-h">{WORDS.plan}</h2>
          {view.today.length ? <Items items={view.today} /> : <p className="t-free">{WORDS.free}</p>}
          {view.tomorrow.length > 0 && <><h3>{WORDS.tomorrow}</h3><Items items={view.tomorrow} /></>}
        </>}
        {back && <p className="t-on">{WORDS.boardedBack}</p>}
        {view.plan && <div className="t-actions"><Link className="t-more" href="/portal/trip">{WORDS.full}</Link></div>}
      </section>
    )
  }
  return null
}

/**
 * «رحلتي» in the portal: the bus from two days before through departure day, then the trip's day (and today's plan
 * when staff turned it on). `compact` shows only what the home's stage hero does not (see TripDayExtra).
 */
export function TripDayCard({ view, meeting, mapUrl, compact }: { view: TripDayView; meeting?: string; mapUrl?: string; compact?: boolean }) {
  if (compact) return <TripDayExtra view={view} />
  const lead = view.riders.find((r) => r.bus) ?? view.riders[0]
  const tel = lead?.supervisorPhone.replace(/[^\d+]/g, '')
  if (view.mode === 'soon') {
    const time = lead?.time
    const at = time ? `${view.departDate}T${time}:00+03:00` : null
    const day = view.day.phase === 'before' ? (view.day.days === 1 ? 'غدًا' : 'بعد غد') : 'اليوم'
    return (
      <section className="trip-card soon" aria-labelledby="trip-h">
        <small>رحلتك {day}</small>
        <h2 id="trip-h">{lead?.bus ? `تتحرك الحافلة ${lead.bus}` : 'تتحرك الحافلة'} {time ? <>الساعة <bdi dir="ltr">{time}</bdi></> : 'في موعد يبلغكم به المشرف'}</h2>
        {at && <Countdown at={at} />}
        <dl className="t-facts">
          <div><dt>مكان التجمع</dt><dd>{meetingText(meeting)}{mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer">الخريطة</a>}</dd></div>
          {view.riders.map((r) => (
            <div key={r.name}><dt>{r.name.split(' ')[0]}</dt><dd>
              {r.bus ? `الحافلة ${r.bus}` : 'الحافلة تُحدد يوم السفر'}{r.seat ? ` · مقعد ${r.seat}` : ''}
              {r.boarded && <em className="t-on">سجّل المشرف صعودك ✓</em>}
            </dd></div>
          ))}
        </dl>
        {updated(lead?.updatedAt ?? null) && <p className="t-updated">آخر تحديث لبيانات الحافلة: {updated(lead!.updatedAt)}</p>}
        <div className="t-actions">
          {tel && <a className="t-go" href={`tel:${tel}`}>اتصل بالمشرف{lead?.supervisor ? ` ${lead.supervisor}` : ''}</a>}
          {view.plan && <Link className="t-more" href="/portal/trip">برنامج الرحلة</Link>}
        </div>
      </section>
    )
  }
  if (view.mode === 'during' && view.day.phase === 'during') {
    const back = view.day.day >= view.day.of - 1
    return (
      <section className="trip-card during" aria-labelledby="trip-h">
        <small>اليوم {view.day.day} من {view.day.of}</small>
        {view.plan ? <>
          <h2 id="trip-h">برنامج اليوم</h2>
          {view.today.length ? <Items items={view.today} /> : <p className="t-free">لا شيء مجدول اليوم. الوقت لك في الحرم.</p>}
          {view.tomorrow.length > 0 && <><h3>غدًا</h3><Items items={view.tomorrow} /></>}
        </> : <>
          <h2 id="trip-h">تقبّل الله منك</h2>
          <p className="t-free">مشرف الحافلة معك طوال الرحلة، واتصل به لأي سؤال.</p>
        </>}
        {back && view.riders.some((r) => r.boardedBack) && <p className="t-on">سجّل المشرف صعودك في رحلة العودة ✓</p>}
        <div className="t-actions">
          <Link className="t-go" href="/guide/umrah">افتح رفيق العمرة</Link>
          {view.plan
            ? <Link className="t-more" href="/portal/trip">البرنامج كاملًا</Link>
            : tel && <a className="t-more" href={`tel:${tel}`}>اتصل بالمشرف</a>}
        </div>
      </section>
    )
  }
  return null
}
