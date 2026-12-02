'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { readFile } from '@/lib/importFile'
import { readTable, splitPasted, type ImportRow } from '@/lib/importList'
import type { Service } from '@/lib/rules'

type Trip = { id: string; name: string; dates: string; seatsLeft: number }
type Result = { ok: true; created: number; skipped: { line: number; name_ar: string; reason: string }[] } | { ok: false; error: string; seatsLeft?: number; message?: string }

const SERVICES: [Service, string][] = [['trip', 'رحلة بدون تأشيرة'], ['trip_visa', 'رحلة شاملة التأشيرة'], ['visa_only', 'تأشيرة فقط']]
const GENDER = { male: 'ذكر', female: 'أنثى', '': '' }

export function ImportList({ trips, initialTrip, today }: { trips: Trip[]; initialTrip?: string; today: string }) {
  const [tripId, setTripId] = useState(trips.find((t) => t.id === initialTrip)?.id ?? trips[0].id)
  const [service, setService] = useState<Service | ''>('')
  const [cells, setCells] = useState<string[][] | null>(null)
  const [source, setSource] = useState('')
  const [paste, setPaste] = useState('')
  const [error, setError] = useState('')
  const [off, setOff] = useState<Set<number>>(new Set())
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const trip = trips.find((t) => t.id === tripId)!

  const read = useMemo(() => (cells ? readTable(cells, today) : null), [cells, today])
  const rows: ImportRow[] = read && 'rows' in read ? read.rows : []
  const chosen = rows.filter((r) => !off.has(r.line))
  const complete = chosen.filter((r) => !r.missing.length && !r.problems.length).length
  const withProblems = chosen.filter((r) => r.problems.length).length
  const short = service && service !== 'visa_only' && chosen.length > trip.seatsLeft

  function load(next: string[][], from: string) {
    setResult(null); setError(''); setSource(from)
    const t = readTable(next, today)
    setCells(next)
    // A repeat in the list starts unticked; everything else is ticked.
    setOff(new Set('rows' in t ? t.rows.filter((r) => r.problems.includes('مكرر في القائمة')).map((r) => r.line) : []))
  }
  async function onFile(file: File) {
    try { load(await readFile(file), file.name) }
    catch (e) {
      const code = e instanceof Error ? e.message : ''
      setError(code === 'no_table' ? 'لم نجد جدولًا في ملف الوورد.' : code === 'unsupported' ? 'ارفع ملف Excel (.xlsx) أو Word (.docx) أو CSV.' : 'تعذّرت قراءة الملف. جرّب نسخ الجدول ولصقه.')
    }
  }
  async function send() {
    if (!service || !cells) return
    setSending(true)
    try {
      const response = await fetch('/admin/bookings/import/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tripId, service, cells, lines: chosen.map((r) => r.line) }),
      })
      setResult(await response.json() as Result)
    } catch { setResult({ ok: false, error: 'network' }) } finally { setSending(false) }
  }
  function toggle(line: number) { setOff((s) => { const n = new Set(s); if (n.has(line)) n.delete(line); else n.add(line); return n }) }

  if (result?.ok) {
    return (
      <section className="imp-done">
        <span className="done-tick" aria-hidden><svg width="40" height="40" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 23l7 7 14-16" /></svg></span>
        <h2 className="h">تم استيراد {result.created} حجز</h2>
        <p>إلى {trip.name}، كلها بانتظار الدفع.</p>
        {result.skipped.length > 0 && (
          <div className="imp-skipped"><b>لم نستورد {result.skipped.length} لأنهم محجوزون في هذه الرحلة من قبل:</b>
            <ul>{result.skipped.map((s) => <li key={s.line}>{s.name_ar} <small>(صف {s.line})</small></li>)}</ul></div>
        )}
        <div className="imp-actions">
          <Link className="btn" href={`/admin/bookings?trip=${tripId}&f=incomplete`}>الحجوزات الناقصة</Link>
          <Link className="back" href={`/admin/bookings?trip=${tripId}`}>كل المسجلين</Link>
        </div>
      </section>
    )
  }

  return (
    <div className="imp">
      <section className="adm-card imp-step">
        <h2><i>1</i> الرحلة والخدمة</h2>
        <label className="f">الرحلة
          <select value={tripId} onChange={(e) => setTripId(e.target.value)}>
            {trips.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.dates} · باقي {t.seatsLeft} مقعد</option>)}
          </select>
        </label>
        <div className="f" role="group" aria-label="الخدمة">الخدمة لكل من في القائمة
          <div className="chips">{SERVICES.map(([s, label]) => <button key={s} type="button" className="chip" aria-pressed={service === s} onClick={() => setService(s)}>{label}</button>)}</div>
        </div>
      </section>

      <section className="adm-card imp-step">
        <h2><i>2</i> القائمة</h2>
        <div className="imp-sources">
          <label className="imp-file">
            <input type="file" accept=".xlsx,.docx,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f) }} />
            <b>ارفع ملف Word أو Excel</b><small>جدول فيه صف عناوين: الاسم، البطاقة، الجواز، الهاتف…</small>
          </label>
          <a className="back imp-template" href="/media/import-template.xlsx" download>نزّل القالب الجاهز (Excel)</a>
        </div>
        <details className="imp-paste">
          <summary>أو انسخ الجدول والصقه هنا</summary>
          <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="علّم الجدول في Word أو Excel مع صف العناوين، انسخه، ثم الصقه هنا" dir="auto" />
          <button type="button" className="back" disabled={!paste.trim()} onClick={() => load(splitPasted(paste), 'نص ملصوق')}>اقرأ الجدول</button>
        </details>
        {error && <p className="reg-warn" role="alert">{error}</p>}
        {read && 'error' in read && <p className="reg-warn" role="alert">{read.error}</p>}
      </section>

      {rows.length > 0 && (
        <section className="adm-card imp-step">
          <h2><i>3</i> راجع قبل الحفظ <small>{source}</small></h2>
          <div className="imp-sum">
            <span><b>{chosen.length}</b> سيُستورد</span>
            <span className="ok"><b>{complete}</b> كاملة</span>
            <span className="gap"><b>{chosen.length - complete - withProblems}</b> ناقصة</span>
            <span className="bad"><b>{withProblems}</b> فيها ملاحظة</span>
          </div>
          {short && <p className="reg-warn" role="alert">في الرحلة {trip.seatsLeft} مقعد فقط والقائمة {chosen.length} شخصًا. ألغِ تحديد بعضهم أو اختر «تأشيرة فقط».</p>}
          <div className="imp-table" role="region" aria-label="المعاينة" tabIndex={0}>
            <table>
              <thead><tr><th /><th>صف</th><th>الاسم</th><th>البطاقة</th><th>الجواز</th><th>الجوال</th><th>الجنسية</th><th>الحالة</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={off.has(r.line) ? 'off' : r.problems.length ? 'bad' : r.missing.length ? 'gap' : 'ok'}>
                    <td><input type="checkbox" checked={!off.has(r.line)} onChange={() => toggle(r.line)} aria-label={`استيراد ${r.name_ar}`} /></td>
                    <td>{r.line}</td>
                    <td><b>{r.name_ar}</b>{r.note && <small>{r.note}</small>}</td>
                    <td dir="ltr">{r.qid || '—'}</td>
                    <td dir="ltr">{r.passport_no || '—'}</td>
                    <td dir="ltr">{r.phone || '—'}</td>
                    <td>{r.nationality || '—'}{r.gender && ` · ${GENDER[r.gender]}`}</td>
                    <td className="imp-state">
                      {r.problems.map((p) => <em key={p} className="bad">{p}</em>)}
                      {r.missing.length > 0 && <em className="gap" title={r.missing.join('، ')}>ناقص {r.missing.length}</em>}
                      {!r.problems.length && !r.missing.length && <em className="ok">كامل</em>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="adm-sub">الناقص يُحفظ فارغًا وتكمّله بعدين من صفحة الحجز («بيانات ناقصة»). الأرقام الخاطئة لا تُحفظ.</p>
          {result && !result.ok && (
            <p className="reg-warn" role="alert">{result.error === 'trip_full' ? `المقاعد المتبقية ${result.seatsLeft} فقط.` : result.message ?? 'تعذّر الاستيراد. حاول مرة أخرى.'}</p>
          )}
          <div className="imp-actions">
            <button type="button" className="btn" disabled={!service || !chosen.length || !!short || sending} onClick={send}>
              {sending ? 'جارٍ الاستيراد…' : !service ? 'اختر الخدمة أولًا' : `استيراد ${chosen.length} حجز`}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
