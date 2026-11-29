import Link from 'next/link'
import { KIND_NAMES } from '@/lib/documents'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth, money } from '@/lib/format'
import { tripStats } from '@/lib/admin'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { STAGE_NAMES, stageOrder } from '@/lib/pipeline'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { todayTasks } from '@/lib/today'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'اليوم' }
const SHOWN = 4
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ trip?: string; done?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const params = await searchParams
  const now = new Date()
  const today = qatarDate(now)
  const [trip, trips] = await Promise.all([pickTrip(db, today, params.trip), listTrips(db)])
  const greeting = `أهلًا ${staff.name.split(' ')[0]}`

  if (!trip) {
    return (
      <main className="adm-main">
        <header className="adm-top"><div><h1 className="h">اليوم</h1><p>{greeting}</p></div></header>
        <p className="adm-empty">لا توجد رحلات بعد.{staff.role === 'admin' && <> ابدأ بإضافة رحلة من <Link href="/admin/trips/new">هنا</Link>.</>}</p>
      </main>
    )
  }
  const [tasks, stats, templates, settings] = await Promise.all([todayTasks(db, trip.id, now), tripStats(db, trip.id), getTemplates(db), getSettings(db)])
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
  const open = tasks.docsToReview.length + tasks.expiring.length + tasks.unpaid.length + tasks.docsMissing.length + tasks.passports.length + tasks.visaToApply + tasks.visaRejected + tasks.unplaced
  const more = (count: number, href: string) => count > SHOWN && <Link className="task-more" href={href}>عرض الكل ({count})</Link>

  return (
    <main className="adm-main">
      <header className="adm-top"><div><h1 className="h">اليوم</h1><p>{greeting} · {trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p></div></header>
      <form className="adm-search top" action="/admin/search" role="search">
        <input type="search" name="q" placeholder="ابحث في كل الرحلات: اسم، جوال، جواز، رقم حجز" aria-label="بحث في كل الرحلات" enterKeyHint="search" />
      </form>
      {params.done === 'password' && <p className="adm-ok" role="status">تم تغيير كلمة المرور.</p>}
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin?trip=${t.id}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}

      <section className="adm-summary" aria-label="ملخص الرحلة">
        <div className="seats">
          <small>{countdown}</small>
          <b>{stats.seats} <span>من {seats} مقعدًا</span></b>
          <i className="meter"><i style={{ width: `${Math.min(100, Math.round((stats.seats / Math.max(1, seats)) * 100))}%` }} /></i>
        </div>
        <dl>
          <div><dt>دفعوا</dt><dd>{stats.paid}</dd></div>
          <div><dt>بانتظار الدفع</dt><dd>{stats.waiting}</dd></div>
          <div><dt>المحصَّل</dt><dd>{money(stats.collected)}</dd></div>
          <div><dt>المنتظَر</dt><dd>{money(stats.due)}</dd></div>
        </dl>
      </section>

      {total > 0 && (
        <section className="adm-person funnel">
          <h2>أين وصل المعتمرون <small>{total} معتمرًا</small></h2>
          <div className="funnel-bar" role="img" aria-label={STAGES.map((s) => `${STAGE_NAMES[s]} ${tasks.stages[s]}`).join('، ')}>
            {STAGES.filter((s) => tasks.stages[s] > 0).map((s) => <i key={s} className={`st-${s}`} style={{ flexGrow: tasks.stages[s] }} />)}
          </div>
          <ul>
            {STAGES.map((s) => <li key={s}><Link href={`/admin/bookings?${tq}view=pipeline&stage=${s}`}><i className={`st-${s}`} /><span>{STAGE_NAMES[s]}</span><b>{tasks.stages[s]}</b></Link></li>)}
          </ul>
        </section>
      )}

      <h2 className="adm-h">يحتاج تصرّفًا {open > 0 && <small>{open}</small>}</h2>
      {open === 0 && <p className="adm-empty">لا شيء ينتظرك الآن. كل الحجوزات في مسارها.</p>}

      {tasks.docsToReview.length > 0 && (
        <section className="task">
          <h3><i className="st-docs" />مستندات تنتظر المراجعة <small>{tasks.docsToReview.length}</small></h3>
          <ul>{tasks.docsToReview.slice(0, SHOWN).map((d) => (
            <li key={d.document_id}><span><b>{d.name_ar}</b><small>{KIND_NAMES[d.kind]} · <span dir="ltr">{d.number}</span></small></span><Link className="back" href={`/admin/bookings/${d.booking_id}?tab=docs`}>راجِع</Link></li>
          ))}</ul>
          {more(tasks.docsToReview.length, `/admin/bookings?${tq}view=pipeline&stage=docs`)}
        </section>
      )}
      {tasks.expiring.length > 0 && (
        <section className="task">
          <h3><i className="st-warn" />مهلة الدفع تنتهي قريبًا <small>{tasks.expiring.length}</small></h3>
          <ul>{tasks.expiring.slice(0, SHOWN).map((b) => (
            <li key={b.id}><span><b>{b.lead_name}</b><small><span dir="ltr">{b.number}</span> · تنتهي <span dir="ltr">{b.hold_until.slice(5, 16).replace('T', ' ')}</span></small></span><Link className="back" href={`/admin/bookings/${b.id}?tab=pay`}>افتح</Link></li>
          ))}</ul>
        </section>
      )}
      {tasks.unpaid.length > 0 && (
        <section className="task">
          <h3><i className="st-pay" />لم يكتمل دفعهم <small>{tasks.unpaid.length}</small></h3>
          <ul>{tasks.unpaid.slice(0, SHOWN).map((b) => (
            <li key={b.booking_id}>
              <span><b>{b.lead_name}</b><small>باقٍ {money(b.remaining)} ريال{b.paid > 0 ? ` · دفع ${money(b.paid)}` : ''}</small></span>
              {reminder && b.lead_phone && <a className="back" target="_blank" rel="noreferrer" href={whatsappLink(b.lead_phone, fill(reminder.body, { 'الاسم': b.lead_name, 'رقم_الحجز': b.number, 'المبلغ': money(b.remaining + b.paid), 'المدفوع': money(b.paid), 'المتبقي': money(b.remaining) }))}>ذكِّر</a>}
              <Link className="back" href={`/admin/bookings/${b.booking_id}?tab=pay`}>سجِّل دفعة</Link>
            </li>
          ))}</ul>
          {more(tasks.unpaid.length, `/admin/bookings?${tq}status=pending`)}
        </section>
      )}
      {tasks.docsMissing.length > 0 && (
        <section className="task">
          <h3><i className="st-docs" />مستندات ناقصة <small>{tasks.docsMissing.length}</small></h3>
          <ul>{tasks.docsMissing.slice(0, SHOWN).map((p) => (
            <li key={p.booking_id + p.name_ar}>
              <span><b>{p.name_ar}</b><small>ينقصه {p.missing === 1 ? 'مستند' : p.missing === 2 ? 'مستندان' : `${p.missing} مستندات`} · <span dir="ltr">{p.number}</span></small></span>
              {docsAsk && p.lead_phone && <a className="back" target="_blank" rel="noreferrer" href={whatsappLink(p.lead_phone, fill(docsAsk.body, { 'الاسم': p.name_ar, 'رقم_الحجز': p.number }))}>اطلبها</a>}
              <Link className="back" href={`/admin/bookings/${p.booking_id}?tab=docs`}>ارفع</Link>
            </li>
          ))}</ul>
          {more(tasks.docsMissing.length, `/admin/bookings?${tq}view=pipeline&stage=docs`)}
        </section>
      )}
      {(tasks.visaToApply > 0 || tasks.visaRejected > 0) && (
        <section className="task">
          <h3><i className="st-visa" />التأشيرات</h3>
          <ul>
            {tasks.visaToApply > 0 && <li><span><b>{tasks.visaToApply} مستنداتهم مكتملة</b><small>جاهزون لتقديم التأشيرة</small></span><Link className="back" href={`/admin/bookings?${tq}view=pipeline&stage=visa`}>افتح القائمة</Link></li>}
            {tasks.visaRejected > 0 && <li><span><b>{tasks.visaRejected} تأشيرة مرفوضة</b><small>تحتاج متابعة مع المعتمر</small></span><Link className="back" href={`/admin/bookings?${tq}view=pipeline&stage=visa`}>افتح</Link></li>}
          </ul>
        </section>
      )}
      {tasks.unplaced > 0 && (
        <section className="task">
          <h3><i className="st-place" />التسكين والحافلات</h3>
          <ul><li><span><b>{tasks.unplaced} دفعوا وبدون غرفة أو حافلة</b><small>وزِّعهم قبل طباعة البطاقات</small></span><Link className="back" href={`/admin/rooms${params.trip === trip.id ? `?trip=${trip.id}` : ''}`}>وزِّع</Link></li></ul>
        </section>
      )}
      {tasks.passports.length > 0 && (
        <section className="task">
          <h3><i className="st-warn" />جوازات تنتهي قريبًا <small>{tasks.passports.length}</small></h3>
          <ul>{tasks.passports.slice(0, SHOWN).map((p) => (
            <li key={p.booking_id + p.name_ar}><span><b>{p.name_ar}</b><small>ينتهي <span dir="ltr">{p.passport_expiry}</span> · <span dir="ltr">{p.number}</span></small></span><Link className="back" href={`/admin/bookings/${p.booking_id}`}>افتح</Link></li>
          ))}</ul>
        </section>
      )}

      <section className="adm-person">
        <h2>التسجيل في آخر 14 يومًا <small>{week} هذا الأسبوع</small></h2>
        <div className="bars" role="img" aria-label={`عدد المسجلين يوميًّا، ${week} في آخر سبعة أيام`}>
          {tasks.daily.map((d) => <span key={d.day} title={`${dayMonth(d.day)}: ${d.people}`}><i style={{ height: `${Math.round((d.people / peak) * 100)}%` }} className={d.people ? undefined : 'zero'} />{d.people > 0 && <b>{d.people}</b>}</span>)}
        </div>
        <div className="bars-axis"><span>{dayMonth(tasks.daily[0].day)}</span><span>اليوم</span></div>
      </section>
    </main>
  )
}
