import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { tripLength, tripSchedule } from '@/lib/tripDay'
import { getTrip } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'جدول الرحلة' }

const EXTRA_ROWS = 3

/** The optional day-by-day plan: hidden from pilgrims until staff turn it on. Generated from the dates until saved here. */
export default async function SchedulePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const [{ id }, q] = await Promise.all([params, searchParams])
  const trip = await getTrip(db, id)
  if (!trip) notFound()
  const { edited, items } = await tripSchedule(db, trip.id)
  const n = tripLength(trip)
  const day = (d: number) => {
    const date = new Date(Date.parse(`${trip.depart_date}T00:00:00Z`) + (d - 1) * 86_400_000).toISOString().slice(0, 10)
    return `اليوم ${d} · ${dayMonth(date)}`
  }
  const rows = [...items, ...Array.from({ length: EXTRA_ROWS }, () => ({ day: items.at(-1)?.day ?? 1, time: '', title: '', note: '' }))]
  const line = q.error?.startsWith('line-') ? q.error.slice(5) : null

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href={`/admin/trips/${trip.id}`}>→ {trip.name}</Link>
      <header className="adm-top"><div>
        <h1 className="h">جدول الرحلة</h1>
        <p>{edited ? 'هذا الجدول كتبه فريق الحملة لهذه الرحلة.' : 'هذا جدول تلقائي من تواريخ الرحلة. عدّله واحفظه ليصبح جدول هذه الرحلة.'} اختياري.</p>
      </div></header>

      <form method="post" action="/admin/do/schedule-visible" className="sched-vis">
        <input type="hidden" name="tripId" value={trip.id} />
        <input type="hidden" name="on" value={trip.show_schedule ? '0' : '1'} />
        <p>{trip.show_schedule
          ? <><strong>البرنامج ظاهر للمعتمرين</strong> في «حجزي» خلال الرحلة.</>
          : <><strong>البرنامج مخفي عن المعتمرين.</strong> يرون في «حجزي» الحافلة وساعة التحرك ويوم الرحلة فقط، ويصلهم تذكير ليلة السفر. فعّله إذا كتبتم جدولًا لهذه الرحلة وستتابعونه.</>}</p>
        <button className={trip.show_schedule ? 'back' : 'btn'} type="submit">{trip.show_schedule ? 'أخفِ البرنامج' : 'اعرض البرنامج للمعتمرين'}</button>
      </form>

      {q.done === 'shown' && <p className="adm-ok" role="status">صار البرنامج ظاهرًا للمعتمرين.</p>}
      {q.done === 'hidden' && <p className="adm-ok" role="status">أُخفي البرنامج عن المعتمرين.</p>}
      {q.done === 'saved' && <p className="adm-ok" role="status">{trip.show_schedule ? 'حُفظ الجدول، ويراه المعتمرون الآن.' : 'حُفظ الجدول. لن يراه المعتمرون حتى تعرضه.'}</p>}
      {q.done === 'reset' && <p className="adm-ok" role="status">عاد الجدول التلقائي.</p>}
      {line && <p className="reg-warn" role="alert">البند {line} غير صحيح: اختر يومًا ضمن الرحلة، واكتب الوقت مثل 05:30، والعنوان حتى 80 حرفًا.</p>}

      <form method="post" action="/admin/do/schedule-save" className="adm-form sched">
        <input type="hidden" name="tripId" value={trip.id} />
        <div className="sched-head" aria-hidden="true"><span>اليوم</span><span>الوقت</span><span>ماذا يحدث</span><span>ملاحظة للمعتمر</span></div>
        {rows.map((r, i) => (
          <fieldset key={i} className="sched-row">
            <legend className="sr-only">البند {i + 1}</legend>
            <label><span className="sr-only">اليوم</span>
              <select name="day" defaultValue={r.day}>{Array.from({ length: n }, (_, k) => <option key={k} value={k + 1}>{day(k + 1)}</option>)}</select>
            </label>
            <label><span className="sr-only">الوقت</span><input name="time" type="time" dir="ltr" defaultValue={r.time} /></label>
            <label><span className="sr-only">ماذا يحدث</span><input name="title" maxLength={80} defaultValue={r.title} placeholder={i >= items.length ? 'بند جديد' : undefined} /></label>
            <label><span className="sr-only">ملاحظة</span><input name="note" maxLength={160} defaultValue={r.note} /></label>
          </fieldset>
        ))}
        <p className="reg-hint">لحذف بند امسح عنوانه. الوقت اختياري. ترتيب البنود داخل اليوم كما هي هنا.</p>
        <div className="adm-row"><button className="btn" type="submit">احفظ الجدول</button></div>
      </form>
      {edited && (
        <form method="post" action="/admin/do/schedule-reset">
          <input type="hidden" name="tripId" value={trip.id} />
          <button className="back" type="submit">ارجع إلى الجدول التلقائي</button>
        </form>
      )}
    </main>
  )
}
