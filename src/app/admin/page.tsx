import Link from 'next/link'
import { redirect } from 'next/navigation'
import { KIND_NAMES } from '@/lib/documents'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth, money } from '@/lib/format'
import { tripStats } from '@/lib/admin'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { STAGE_NAMES, stageOrder } from '@/lib/pipeline'
import { AdmIcon, type IconName } from '@/components/AdmIcon'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { todayTasks } from '@/lib/today'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { expireHolds } from '@/lib/expiry'
import { getSettings, qatarDate } from '@/lib/trips'
import { licenseWarning } from '@/lib/settingsAdmin'
import { licenseText } from '@/components/settings/words'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'اليوم' }
const SHOWN = 4
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ trip?: string; done?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  // A supervisor's home is the day on the road, not the booking desk.
  if (staff.role === 'supervisor') redirect('/admin/today')
  const params = await searchParams
  const now = new Date()
  await expireHolds(db, now)
  const today = qatarDate(now)
  const [trip, trips] = await Promise.all([pickTrip(db, today, params.trip), listTrips(db)])
  const greeting = `أهلًا ${staff.name.split(' ')[0]}`
  const settings = await getSettings(db)
  // The owner is told ahead of time when the campaign's licence is about to run out (or has).
  const licence = staff.role === 'admin' ? licenseWarning(settings, now) : null
  const licenceBanner = licence && (
    <p className={`reg-warn set-licence${licence.daysLeft < 0 ? ' over' : ''}`}>
      {licenseText(licence.daysLeft)} — <Link href="/admin/settings?s=campaign">حدّث البيانات</Link>
    </p>
  )

  if (!trip) {
    return (
      <main className="adm-main">
        <header className="adm-top"><div><h1 className="h">اليوم</h1><p>{greeting}</p></div></header>
        {licenceBanner}
        <p className="adm-empty">لا توجد رحلات بعد.{staff.role === 'admin' && <> ابدأ بإضافة رحلة من <Link href="/admin/trips/new">هنا</Link>.</>}</p>
      </main>
    )
  }
  const [tasks, stats, templates] = await Promise.all([todayTasks(db, trip.id, now), tripStats(db, trip.id), getTemplates(db)])
  const STAGES = stageOrder(trip.pay_timing)
  const tq = params.trip === trip.id ? `trip=${trip.id}&` : ''
  const seats = capacity(trip)
  const left = daysBetween(today, trip.depart_date)
  const countdown = left > 1 ? `باقي ${left} يومًا على السفر` : left === 1 ? 'السفر غدًا' : left === 0 ? 'السفر اليوم' : trip.return_date >= today ? 'الرحلة جارية الآن' : 'انتهت الرحلة'
  const reminder = templates.find((t) => t.key === 'pay_reminder')
  const docsAsk = templates.find((t) => t.key === 'docs_missing')
  const fill = (body: string, v: Record<string, string>) => renderTemplate(body, { 'الرحلة': trip.name, 'تاريخ_السفر': dayMonth(trip.depart_date), 'رقم_المكتب': settings.phone ?? '', 'مكان_التجمع': settings.meeting_point ?? '', ...v })
  const peak = Math.max(1, ...tasks.daily.map((d) => d.people))
  const week = tasks.daily.slice(-7).reduce((n, d) => n + d.people, 0)
  const total = STAGES.reduce((n, s) => n + tasks.stages[s], 0)
  // Money is for the owner only: booking staff and supervisors never see amounts.
  const fin = staff.role === 'admin'
  const open = tasks.docsToReview.length + tasks.expiring.length + (fin ? tasks.unpaid.length : 0) + tasks.docsMissing.length + tasks.passports.length + tasks.visaToApply + tasks.visaRejected + tasks.visaToMatch + tasks.unplaced
  const more = (count: number, href: string) => count > SHOWN && <Link className="task-more" href={href}>عرض الكل ({count})</Link>

  const tripQ = params.trip === trip.id ? `?trip=${trip.id}` : ''
  const counters: { key: string; icon: IconName; label: string; count: number; href: string; tone: string }[] = [
    { key: 'review', icon: 'docs', label: 'مستندات للمراجعة', count: tasks.docsToReview.length, href: '#t-review', tone: 'gold' },
    ...(fin ? [{ key: 'unpaid', icon: 'pay' as IconName, label: 'لم يكتمل دفعهم', count: tasks.unpaid.length, href: '#t-unpaid', tone: 'maroon' }] : []),
    { key: 'missing', icon: 'docs', label: 'مستندات ناقصة', count: tasks.docsMissing.length, href: '#t-missing', tone: 'gold' },
    { key: 'visa', icon: 'visa', label: 'جاهزون للتأشيرة', count: tasks.visaToApply, href: `/admin/bookings?${tq}view=pipeline&stage=visa`, tone: 'green' },
    { key: 'rejected', icon: 'visa', label: 'تأشيرة مرفوضة', count: tasks.visaRejected, href: `/admin/bookings?${tq}view=pipeline&stage=visa`, tone: 'red' },
    { key: 'match', icon: 'visa', label: 'تأشيرات بانتظار المطابقة', count: tasks.visaToMatch, href: `/admin/bookings?${tq}view=pipeline&stage=visa&tag=verify`, tone: 'gold' },
    { key: 'expiring', icon: 'clock', label: 'مهلة تنتهي قريبًا', count: tasks.expiring.length, href: '#t-expiring', tone: 'red' },
    { key: 'place', icon: 'bed', label: 'بدون غرفة أو حافلة', count: tasks.unplaced, href: `/admin/rooms${tripQ}`, tone: 'gray' },
    { key: 'passports', icon: 'passport', label: 'جوازات تنتهي قريبًا', count: tasks.passports.length, href: '#t-passports', tone: 'red' },
  ]
  const active = counters.filter((c) => c.count > 0)
  const shortcuts: { icon: IconName; label: string; href: string; admin?: boolean }[] = [
    { icon: 'people', label: 'المسجلون', href: `/admin/bookings${tripQ}` },
    { icon: 'route', label: 'مسار المعتمرين', href: `/admin/bookings?${tq}view=pipeline` },
    { icon: 'bed', label: 'التسكين', href: `/admin/rooms${tripQ}` },
    { icon: 'scan', label: 'تحضير الركاب', href: `/admin/boarding?trip=${trip.id}` },
    { icon: 'card', label: 'البطاقات', href: `/admin/cards${tripQ}` },
    { icon: 'print', label: 'كشف PDF', href: `/admin/print${tripQ}` },
    { icon: 'download', label: 'ملف Excel', href: `/admin/export${tripQ}` },
    { icon: 'pay', label: 'الأرقام', href: '/admin/numbers', admin: true },
    { icon: 'plus', label: 'رحلة جديدة', href: '/admin/trips/new', admin: true },
  ]
  const seatShare = Math.min(100, Math.round((stats.seats / Math.max(1, seats)) * 100))
  const collectedShare = stats.collected + stats.due > 0 ? Math.round((stats.collected / (stats.collected + stats.due)) * 100) : 0

  return (
    <main className="adm-main dash-page" data-title="اليوم">
      <header className="adm-top dash-head">
        <div>
          <h1 className="h">{greeting}</h1>
          <p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p>
        </div>
        <span className="dash-countdown">{countdown}</span>
      </header>
      {params.done === 'password' && <p className="adm-ok" role="status">تم تغيير كلمة المرور.</p>}
      {licenceBanner}
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin?trip=${t.id}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      <form className="adm-search top dash-search" action="/admin/search" role="search">
        <input type="search" name="q" placeholder="ابحث في كل الرحلات: اسم، جوال، جواز، رقم حجز" aria-label="بحث في كل الرحلات" enterKeyHint="search" />
      </form>

      <section className="kpis" aria-label="أرقام الرحلة">
        <Link href={`/admin/bookings${tripQ}`} className="kpi">
          <span className="kpi-icon green"><AdmIcon name="bus" /></span>
          <small>المقاعد المحجوزة</small>
          <b>{stats.seats}<span> / {seats}</span></b>
          <i className="meter"><i style={{ width: `${seatShare}%` }} /></i>
        </Link>
        {fin && <><Link href={`/admin/bookings?${tq}status=paid`} className="kpi">
          <span className="kpi-icon maroon"><AdmIcon name="money" /></span>
          <small>المحصَّل</small>
          <b>{money(stats.collected)}<span> ريال</span></b>
          <i className="meter"><i style={{ width: `${collectedShare}%` }} /></i>
        </Link>
        <Link href={`/admin/bookings?${tq}status=pending`} className="kpi">
          <span className="kpi-icon gold"><AdmIcon name="pay" /></span>
          <small>المنتظَر تحصيله</small>
          <b>{money(stats.due)}<span> ريال</span></b>
          <em>{stats.waiting} حجز بانتظار الدفع</em>
        </Link></>}
        <Link href={`/admin/bookings${tripQ}`} className="kpi">
          <span className="kpi-icon gray"><AdmIcon name="people" /></span>
          <small>الحجوزات</small>
          <b>{stats.bookings}<span> حجز</span></b>
          <em>{stats.people} معتمرًا{fin ? ` · دفع ${stats.paid}` : ''}</em>
        </Link>
      </section>

      <div className="dash">
        <div className="dash-main">
          <section className="dash-card dash-tasks">
            <h2>يحتاج تصرّفًا {open > 0 && <small>{open}</small>}</h2>
            {active.length === 0 ? <p className="dash-calm"><AdmIcon name="check" size={20} /> لا شيء ينتظرك الآن. كل الحجوزات في مسارها.</p> : (
              <div className="counters">
                {active.map((c) => (
                  <Link key={c.key} href={c.href} className={`counter ${c.tone}`}>
                    <AdmIcon name={c.icon} size={20} />
                    <span>{c.label}</span>
                    <b>{c.count}</b>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {(tasks.docsToReview.length + tasks.expiring.length + (fin ? tasks.unpaid.length : 0) + tasks.docsMissing.length + tasks.passports.length) > 0 && (
            <section className="dash-card task-group">
              <h2>بالتفصيل</h2>
              {tasks.docsToReview.length > 0 && (
                <details className="task" id="t-review" open>
                  <summary><i className="st-docs" />مستندات تنتظر المراجعة <small>{tasks.docsToReview.length}</small></summary>
                  <ul>{tasks.docsToReview.slice(0, SHOWN).map((d) => (
                    <li key={d.document_id}><span><b>{d.name_ar}</b><small>{KIND_NAMES[d.kind]} · <span dir="ltr">{d.number}</span></small></span><Link className="back" href={`/admin/bookings/${d.booking_id}?tab=docs`}>راجِع</Link></li>
                  ))}</ul>
                  {more(tasks.docsToReview.length, `/admin/bookings?${tq}view=pipeline&stage=docs`)}
                </details>
              )}
              {tasks.expiring.length > 0 && (
                <details className="task" id="t-expiring" open>
                  <summary><i className="st-warn" />مهلة الدفع تنتهي قريبًا <small>{tasks.expiring.length}</small></summary>
                  <ul>{tasks.expiring.slice(0, SHOWN).map((b) => (
                    <li key={b.id}><span><b>{b.lead_name}</b><small><span dir="ltr">{b.number}</span> · تنتهي <span dir="ltr">{b.hold_until.slice(5, 16).replace('T', ' ')}</span></small></span><Link className="back" href={`/admin/bookings/${b.id}?tab=pay`}>افتح</Link></li>
                  ))}</ul>
                </details>
              )}
              {fin && tasks.unpaid.length > 0 && (
                <details className="task" id="t-unpaid">
                  <summary><i className="st-pay" />لم يكتمل دفعهم <small>{tasks.unpaid.length}</small></summary>
                  <ul>{tasks.unpaid.slice(0, SHOWN).map((b) => (
                    <li key={b.booking_id}>
                      <span><b>{b.lead_name}</b><small>باقٍ {money(b.remaining)} ريال{b.paid > 0 ? ` · دفع ${money(b.paid)}` : ''}</small></span>
                      {reminder && b.lead_phone && <a className="back" target="_blank" rel="noreferrer" href={whatsappLink(b.lead_phone, fill(reminder.body, { 'الاسم': b.lead_name, 'رقم_الحجز': b.number, 'المبلغ': money(b.remaining + b.paid), 'المدفوع': money(b.paid), 'المتبقي': money(b.remaining) }))}>ذكِّر</a>}
                      <Link className="back" href={`/admin/bookings/${b.booking_id}?tab=pay`}>سجِّل دفعة</Link>
                    </li>
                  ))}</ul>
                  {more(tasks.unpaid.length, `/admin/bookings?${tq}status=pending`)}
                </details>
              )}
              {tasks.docsMissing.length > 0 && (
                <details className="task" id="t-missing">
                  <summary><i className="st-docs" />مستندات ناقصة <small>{tasks.docsMissing.length}</small></summary>
                  <ul>{tasks.docsMissing.slice(0, SHOWN).map((p) => (
                    <li key={p.booking_id + p.name_ar}>
                      <span><b>{p.name_ar}</b><small>ينقصه {p.missing === 1 ? 'مستند' : p.missing === 2 ? 'مستندان' : `${p.missing} مستندات`} · <span dir="ltr">{p.number}</span></small></span>
                      {docsAsk && p.lead_phone && <a className="back" target="_blank" rel="noreferrer" href={whatsappLink(p.lead_phone, fill(docsAsk.body, { 'الاسم': p.name_ar, 'رقم_الحجز': p.number }))}>اطلبها</a>}
                      <Link className="back" href={`/admin/bookings/${p.booking_id}?tab=docs`}>ارفع</Link>
                    </li>
                  ))}</ul>
                  {more(tasks.docsMissing.length, `/admin/bookings?${tq}view=pipeline&stage=docs`)}
                </details>
              )}
              {tasks.passports.length > 0 && (
                <details className="task" id="t-passports">
                  <summary><i className="st-warn" />جوازات تنتهي قريبًا <small>{tasks.passports.length}</small></summary>
                  <ul>{tasks.passports.slice(0, SHOWN).map((p) => (
                    <li key={p.booking_id + p.name_ar}><span><b>{p.name_ar}</b><small>ينتهي <span dir="ltr">{p.passport_expiry}</span> · <span dir="ltr">{p.number}</span></small></span><Link className="back" href={`/admin/bookings/${p.booking_id}`}>افتح</Link></li>
                  ))}</ul>
                </details>
              )}
            </section>
          )}
        </div>

        <aside className="dash-side">
          <section className="dash-card">
            <h2>اختصارات</h2>
            <div className="shortcuts">
              {shortcuts.filter((x) => !x.admin || staff.role === 'admin').map((x) => (
                <Link key={x.label} href={x.href} className="shortcut"><AdmIcon name={x.icon} size={22} /><span>{x.label}</span></Link>
              ))}
            </div>
          </section>

          {total > 0 && (
            <section className="dash-card funnel">
              <h2>أين وصل المعتمرون <small>{total}</small></h2>
              <div className="funnel-bar" role="img" aria-label={STAGES.map((s) => `${STAGE_NAMES[s]} ${tasks.stages[s]}`).join('، ')}>
                {STAGES.filter((s) => tasks.stages[s] > 0).map((s) => <i key={s} className={`st-${s}`} style={{ flexGrow: tasks.stages[s] }} />)}
              </div>
              <ul>
                {STAGES.map((s) => <li key={s}><Link href={`/admin/bookings?${tq}view=pipeline&stage=${s}`}><i className={`st-${s}`} /><span>{STAGE_NAMES[s]}</span><b>{tasks.stages[s]}</b></Link></li>)}
              </ul>
            </section>
          )}

          <section className="dash-card">
            <h2>التسجيل في آخر 14 يومًا <small>{week} هذا الأسبوع</small></h2>
            <div className="bars" role="img" aria-label={`عدد المسجلين يوميًّا، ${week} في آخر سبعة أيام`}>
              {tasks.daily.map((d) => <span key={d.day} title={`${dayMonth(d.day)}: ${d.people}`}><i style={{ height: `${Math.round((d.people / peak) * 100)}%` }} className={d.people ? undefined : 'zero'} />{d.people > 0 && <b>{d.people}</b>}</span>)}
            </div>
            <div className="bars-axis"><span>{dayMonth(tasks.daily[0].day)}</span><span>اليوم</span></div>
          </section>
        </aside>
      </div>
    </main>
  )
}
