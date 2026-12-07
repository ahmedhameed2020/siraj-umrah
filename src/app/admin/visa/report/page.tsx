import Link from 'next/link'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { dateRange } from '@/lib/format'
import { permissionsOf } from '@/lib/permissions'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { REJECT_NAMES } from '@/lib/visaApps'
import { batchesOf, visaStats } from '@/lib/visaReport'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الدفعات والأرقام' }

const FLASH: Record<string, string> = { assigned: 'حُفظ المسؤول عن الدفعة.' }

export default async function VisaReportPage({ searchParams }: { searchParams: Promise<{ trip?: string; done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const perms = await permissionsOf(db, staff)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!(await featureState(db)).visaCentre || !perms.has('visa.view') || !trip) return <main className="adm-main"><p className="adm-empty">ليست لديك صلاحية مركز التأشيرات. <Link href="/admin/visa">ارجع</Link></p></main>
  const [apps, batches, team] = await Promise.all([
    db.all<{ status: string; submitted_at: string | null; issued_at: string | null; error_category: string | null }>("SELECT status, submitted_at, issued_at, error_category FROM visa_applications WHERE trip_id = ? AND status <> 'withdrawn'", trip.id),
    batchesOf(db, trip.id),
    db.all<{ id: string; name: string }>('SELECT id, name FROM staff WHERE active = 1 ORDER BY name'),
  ])
  const st = visaStats(apps)
  const manage = perms.has('visa.manage')
  const back = `/admin/visa/report?trip=${trip.id}`
  return (
    <main className="adm-main visa-centre">
      <Link className="adm-back" href={`/admin/visa?trip=${trip.id}`}>← مركز التأشيرات</Link>
      <header className="adm-top visa-head">
        <div><h1 className="h">الدفعات والأرقام</h1><p>{trip.name}، {dateRange(trip.depart_date, trip.return_date)}</p></div>
        <div className="adm-top-acts">
          <Link className="back" href={`/admin/visa/sheet?trip=${trip.id}`}>كشف الرحلة للطباعة</Link>
          <a className="back" href={`/admin/visa/sheet/csv?trip=${trip.id}`}>ملف Excel للرحلة</a>
        </div>
      </header>
      {q.done && FLASH[q.done] && <p className="adm-ok" role="status">{FLASH[q.done]}</p>}
      {q.error && <p className="reg-warn" role="alert">{q.error === 'invalid' ? 'اختر موظفًا من القائمة.' : 'لم تُحفظ: الدفعة غير موجودة.'}</p>}

      <section className="visa-stats" aria-label="الأرقام">
        <div><small>نسبة القبول</small><b>{st.rate == null ? '—' : `${st.rate}%`}</b><span>{st.issued} صدرت، {st.rejected} رُفضت</span></div>
        <div><small>متوسط وقت الإصدار</small><b>{st.avgDays == null ? '—' : st.avgDays}</b><span>{st.avgDays == null ? 'لا تأشيرة صادرة بعد' : 'يوم من التقديم للإصدار'}</span></div>
        <div><small>قُدّمت</small><b>{st.submitted}</b><span>{st.waiting} تنتظر الرد</span></div>
      </section>

      <section className="visa-panel" aria-label="أسباب الرفض">
        <div className="visa-panel-head"><h2>أسباب الرفض</h2></div>
        {st.reasons.length === 0
          ? <p className="visa-none">لا رفض حتى الآن.</p>
          : <ul className="visa-reasons">{st.reasons.map((r) => (
              <li key={r.category}><span>{REJECT_NAMES[r.category as keyof typeof REJECT_NAMES] ?? r.category}</span><i style={{ width: `${Math.round((r.count / st.rejected) * 100)}%` }} aria-hidden="true" /><b>{r.count}</b></li>
            ))}</ul>}
      </section>

      <section className="visa-panel" aria-label="الدفعات">
        <div className="visa-panel-head"><h2>الدفعات <small>{batches.length}</small></h2></div>
        {batches.length === 0 && <p className="visa-none">لا دفعات بعد. تُنشأ الدفعة من «جاهز للتقديم».</p>}
        <ul className="visa-list visa-batches">
          {batches.map((b) => (
            <li key={b.id}>
              <div className="visa-person"><b>{b.name}</b><small>{b.total} معتمرين، {b.issued} صدرت، {b.rejected} رُفضت، {b.open} لم يُحسم</small></div>
              {manage
                ? <form method="post" action="/admin/visa/do" className="visa-assign">
                    <input type="hidden" name="op" value="assign" /><input type="hidden" name="batchId" value={b.id} /><input type="hidden" name="back" value={back} />
                    <label>المسؤول<select name="staffId" defaultValue={b.assignee_id ?? ''}><option value="">بلا مسؤول</option>{team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                    <button className="back sm" type="submit">حفظ</button>
                  </form>
                : <span className="visa-age ok">{b.assignee_name ?? 'بلا مسؤول'}</span>}
              <span className="visa-sheet-links">
                <Link className="back sm" href={`/admin/visa/sheet?trip=${trip.id}&batch=${b.id}`}>طباعة</Link>
                <a className="back sm" href={`/admin/visa/sheet/csv?trip=${trip.id}&batch=${b.id}`}>Excel</a>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
