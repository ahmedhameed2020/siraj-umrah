import Link from 'next/link'
import { getDb } from '@/lib/env'
import { ERROR_NAMES } from '@/lib/visaApps'
import { permissionsOf } from '@/lib/permissions'
import { ISSUES, OUTSIDE_STEPS, pilotReport } from '@/lib/pilot'
import { FAILURE_NAMES } from '@/lib/passportBatch'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تجربة مركز التأشيرات' }

/** The field pilot: what staff note as they go, and the numbers the owner reads at the end. */
export default async function PilotPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const perms = await permissionsOf(db, staff)
  const q = await searchParams
  const today = qatarDate(new Date())
  const ok = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined)
  const from = ok(q.from) ?? new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10)
  const to = ok(q.to) ?? today
  const owner = staff.role === 'admin' || perms.has('visa.manage')
  const r = owner ? await pilotReport(db, { from, to }) : null
  return (
    <main className="adm-main pilot">
      <Link className="adm-link adm-back" href="/admin/visa">→ مركز التأشيرات</Link>
      <header className="adm-top"><div><h1 className="h">تجربة مركز التأشيرات</h1><p>سجّل ما تلاحظه أثناء العمل. الأرقام هنا أعداد وأزمنة فقط، بلا أسماء ولا أرقام جوازات.</p></div></header>
      {q.done && <p className="adm-ok" role="status">شكرًا، سُجّلت ملاحظتك.</p>}
      {q.error && <p className="reg-warn" role="alert">اكتب الملاحظة أولًا.</p>}

      <div className="pilot-forms">
        <form method="post" action="/admin/pilot/event" className="adm-form">
          <h2>خطوة ما زالت خارج النظام</h2>
          <input type="hidden" name="kind" value="outside" />
          <div className="chips">{OUTSIDE_STEPS.map((s) => <label key={s} className="chip-check"><input type="radio" name="label" value={s} /><span>{s}</span></label>)}</div>
          <label className="f">أو اكتبها<input name="other" type="text" maxLength={120} /></label>
          <button className="btn" type="submit">سجّل</button>
        </form>
        <form method="post" action="/admin/pilot/event" className="adm-form">
          <h2>مشكلة تشغيلية</h2>
          <input type="hidden" name="kind" value="issue" />
          <div className="chips">{ISSUES.map((s) => <label key={s} className="chip-check"><input type="radio" name="label" value={s} /><span>{s}</span></label>)}</div>
          <label className="f">أو اكتبها<input name="other" type="text" maxLength={120} /></label>
          <button className="btn" type="submit">سجّل</button>
        </form>
        <form method="post" action="/admin/pilot/event" className="adm-form">
          <h2>ملاحظة</h2>
          <input type="hidden" name="kind" value="note" />
          <label className="f">ما الذي أبطأك أو أربكك؟ <small>بلا أسماء ولا أرقام</small><textarea name="label" rows={3} maxLength={300} required /></label>
          <button className="btn" type="submit">سجّل الملاحظة</button>
        </form>
      </div>

      {r && (
        <section className="pilot-report">
          <form className="pilot-range" method="get"><label>من <input type="date" name="from" defaultValue={from} /></label><label>إلى <input type="date" name="to" defaultValue={to} /></label><button className="back sm" type="submit">عرض</button></form>
          <div className="pilot-cards">
            <div><b>{Math.round(r.ocr.rate * 100)}٪</b><span>نجاح قراءة الجوازات ({r.ocr.ok} من {r.ocr.read})</span></div>
            <div><b>{(r.ocr.avgMsPerPassport / 1000).toFixed(1)} ث</b><span>متوسط قراءة الجواز</span></div>
            <div><b>{r.ocr.corrections}</b><span>تصحيحات يدوية</span></div>
            <div><b>{r.duplicates}</b><span>مكرر في الدفعات</span></div>
            <div><b>{r.perPilgrim.medianMinutes} د</b><span>وسيط تجهيز المعتمر حتى التقديم ({r.perPilgrim.count})</span></div>
            <div><b>{r.unclear}</b><span>نتائج غير مؤكدة</span></div>
            <div><b>{r.ocr.reviewSecondsPerPassport} ث</b><span>متوسط مراجعة الجواز قبل الحفظ</span></div>
            <div><b>{r.saved ? `${Math.round(r.saved.minutesSaved / 60 * 10) / 10} س` : '—'}</b><span>{r.saved ? `وقت موفَّر تقديريًا على ${r.saved.passports} جواز (يدويًا ${r.saved.manualMinutes} د للجواز)` : 'الوقت الموفَّر: حدّد تقدير المكتب أدناه'}</span></div>
          </div>
          {staff.role === 'admin' && (
            <form method="post" action="/admin/pilot/event" className="pilot-range">
              <input type="hidden" name="kind" value="baseline" />
              <label>كم دقيقة يأخذ الجواز يدويًا اليوم؟ <input name="minutes" type="number" min={1} max={240} defaultValue={r.saved?.manualMinutes ?? ''} required /></label>
              <button className="back sm" type="submit">حفظ التقدير</button>
            </form>
          )}
          <h2>أسباب فشل القراءة</h2>
          <ul>{(Object.keys(r.failures) as (keyof typeof r.failures)[]).map((k) => <li key={k}>{FAILURE_NAMES[k]}: {r.failures[k]}</li>)}</ul>
          <h2>المشكلات التشغيلية</h2>
          {r.issues.length ? <ul>{r.issues.map((o) => <li key={o.label}>{o.label}: {o.count}</li>)}</ul> : <p className="reg-hint">لا شيء بعد.</p>}
          <h2>دفعات عمل التأشيرات</h2>
          {r.batches.length ? <table className="paper-table"><thead><tr><th>الدفعة</th><th>المعتمرون</th><th>قُدِّم</th><th>المدة بالدقائق</th></tr></thead><tbody>{r.batches.map((b) => <tr key={b.name}><td>{b.name}</td><td>{b.pilgrims}</td><td>{b.submitted}</td><td>{b.minutes ?? '—'}</td></tr>)}</tbody></table> : <p className="reg-hint">لا دفعات بعد.</p>}
          <h2>أخطاء التقديم</h2>
          {r.errors.length ? <ul>{r.errors.map((e) => <li key={e.category}>{ERROR_NAMES[e.category as keyof typeof ERROR_NAMES] ?? e.category}: {e.count}</li>)}</ul> : <p className="reg-hint">لا أخطاء مسجّلة.</p>}
          <h2>خطوات خارج النظام</h2>
          {r.outside.length ? <ul>{r.outside.map((o) => <li key={o.label}>{o.label}: {o.count}</li>)}</ul> : <p className="reg-hint">لا شيء بعد.</p>}
          <h2>ملاحظات الموظفين</h2>
          {r.notes.length ? <ul>{r.notes.map((n, i) => <li key={i}>{n.label} <small dir="ltr">{n.created_at.slice(0, 10)}</small></li>)}</ul> : <p className="reg-hint">لا ملاحظات بعد.</p>}
        </section>
      )}
    </main>
  )
}
