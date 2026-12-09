'use client'

import Link from 'next/link'
import { useState } from 'react'

/*
 * Reads a «واصل» export, an Excel sheet or a CSV on this device, finds the phone / name / label / note /
 * last-message columns by their headers (or the column that looks like phone numbers), shows what a real
 * import would do, then sends the rows in chunks. Only parsed rows leave the device.
 */
type Row = { phone: string; name?: string; label?: string; note?: string; last_message?: string }
type Report = { added: number; updated: number; unchanged: number; rejected: Array<{ row: number; phone: string }>; linked: number }
type Field = keyof Row

const CHUNK = 250
const HEADERS: Record<Field, RegExp> = {
  phone: /(phone|mobile|number|whats|tel|رقم|الرقم|جوال|الجوال|هاتف|موبايل|واتساب)/i,
  name: /(name|الاسم|اسم)/i,
  label: /(label|tag|category|تصنيف|التصنيف|وسم|فئة)/i,
  note: /(note|comment|ملاحظ)/i,
  last_message: /(last|date|time|آخر|تاريخ|وقت)/i,
}
const looksLikePhone = (v: unknown) => String(v ?? '').replace(/\D/g, '').length >= 8 && /^[+\d\s()\-.]+$/.test(String(v ?? '').trim())

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  const sep = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

function toRows(table: unknown[][]): { rows: Row[]; columns: Partial<Record<Field, string>> } {
  if (!table.length) return { rows: [], columns: {} }
  const head = table[0].map((c) => String(c ?? '').trim())
  const hasHeader = !head.some(looksLikePhone)
  const at: Partial<Record<Field, number>> = {}
  if (hasHeader) {
    // Phone first, so a «رقم الجوال» header is not taken as a name.
    for (const f of ['phone', 'label', 'note', 'last_message', 'name'] as Field[]) {
      const i = head.findIndex((h, idx) => HEADERS[f].test(h) && !Object.values(at).includes(idx))
      if (i >= 0) at[f] = i
    }
  }
  const body = hasHeader ? table.slice(1) : table
  if (at.phone === undefined) {
    const width = Math.max(...body.slice(0, 50).map((r) => r.length))
    let best = -1, score = 0
    for (let c = 0; c < width; c++) {
      const n = body.slice(0, 50).filter((r) => looksLikePhone(r[c])).length
      if (n > score) { score = n; best = c }
    }
    if (best >= 0) at.phone = best
    if (at.name === undefined && !hasHeader) {
      const other = [...Array(width).keys()].find((c) => c !== best && body.slice(0, 20).some((r) => /[\p{L}]/u.test(String(r[c] ?? ''))))
      if (other !== undefined) at.name = other
    }
  }
  if (at.phone === undefined) return { rows: [], columns: {} }
  const cell = (r: unknown[], f: Field) => {
    const i = at[f]
    if (i === undefined) return undefined
    const v = r[i]
    if (v instanceof Date) return v.toISOString().slice(0, 16).replace('T', ' ')
    return v == null ? undefined : String(v)
  }
  const rows = body.map((r) => ({ phone: cell(r, 'phone') ?? '', name: cell(r, 'name'), label: cell(r, 'label'), note: cell(r, 'note'), last_message: cell(r, 'last_message') }))
    .filter((r) => r.phone || r.name)
  const columns = Object.fromEntries(Object.entries(at).map(([f, i]) => [f, hasHeader ? head[i!] : `العمود ${i! + 1}`])) as Partial<Record<Field, string>>
  return { rows, columns }
}

async function send(rows: Row[], dryRun: boolean, fileName: string, onProgress: (done: number) => void): Promise<Report> {
  const total: Report = { added: 0, updated: 0, unchanged: 0, rejected: [], linked: 0 }
  for (let i = 0; i < rows.length; i += CHUNK) {
    const res = await fetch('/admin/api/customers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: rows.slice(i, i + CHUNK), dryRun, startRow: i + 2, fileName }),
    })
    if (!res.ok) throw new Error(res.status === 401 ? 'انتهت جلستك. سجّل الدخول ثم أعد المحاولة.' : 'تعذّر الإرسال. تحقق من الاتصال ثم أعد المحاولة.')
    const r = await res.json() as Report
    total.added += r.added; total.updated += r.updated; total.unchanged += r.unchanged; total.linked += r.linked
    total.rejected.push(...r.rejected)
    onProgress(Math.min(rows.length, i + CHUNK))
  }
  return total
}

const NAMES: Record<Field, string> = { phone: 'الرقم', name: 'الاسم', label: 'التصنيف', note: 'الملاحظة', last_message: 'آخر رسالة' }
const fmt = (n: number) => n.toLocaleString('ar-EG')

export function ImportContacts({ maxRows }: { maxRows: number }) {
  const [file, setFile] = useState<string>('')
  const [rows, setRows] = useState<Row[]>([])
  const [columns, setColumns] = useState<Partial<Record<Field, string>>>({})
  const [preview, setPreview] = useState<Report | null>(null)
  const [done, setDone] = useState<Report | null>(null)
  const [busy, setBusy] = useState<string>('')
  const [error, setError] = useState('')

  async function pick(f: File | undefined) {
    if (!f) return
    setFile(f.name); setPreview(null); setDone(null); setError(''); setRows([])
    try {
      setBusy('نقرأ الملف…')
      let table: unknown[][]
      if (/\.xlsx$/i.test(f.name)) {
        const { default: readXlsxFile } = await import('read-excel-file/browser')
        const sheets = await readXlsxFile(f)
        table = (sheets.slice().sort((a, b) => b.data.length - a.data.length)[0]?.data ?? []) as unknown[][]
      } else if (/\.(csv|txt)$/i.test(f.name)) {
        table = parseCsv((await f.text()).replace(/^﻿/, ''))
      } else throw new Error('اختر ملف Excel بصيغة ‎.xlsx أو ملف CSV.')
      const parsed = toRows(table)
      if (!parsed.rows.length) throw new Error('لم نجد عمودًا فيه أرقام جوالات في هذا الملف.')
      if (parsed.rows.length > maxRows) throw new Error(`الملف فيه ${fmt(parsed.rows.length)} صفًّا، والحد ${fmt(maxRows)} في المرة الواحدة. قسّمه على ملفين.`)
      setRows(parsed.rows); setColumns(parsed.columns)
      setBusy('نقارن مع العملاء الحاليين…')
      setPreview(await send(parsed.rows, true, f.name, () => {}))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّرت قراءة الملف.')
    } finally { setBusy('') }
  }

  async function confirm() {
    setError('')
    try {
      setBusy(`نستورد… 0 من ${fmt(rows.length)}`)
      setDone(await send(rows, false, file, (n) => setBusy(`نستورد… ${fmt(n)} من ${fmt(rows.length)}`)))
      setPreview(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر الاستيراد.')
    } finally { setBusy('') }
  }

  if (done) {
    return (
      <section className="crm-card crm-import-done" role="status">
        <h2>تم الاستيراد</h2>
        <dl className="crm-kv">
          <div><dt>أرقام جديدة</dt><dd>{fmt(done.added)}</dd></div>
          <div><dt>حُدِّثت (الاسم أو آخر رسالة)</dt><dd>{fmt(done.updated)}</dd></div>
          <div><dt>بلا تغيير</dt><dd>{fmt(done.unchanged)}</dd></div>
          {done.rejected.length > 0 && <div className="bad"><dt>مرفوضة (رقم ناقص)</dt><dd>{fmt(done.rejected.length)}</dd></div>}
        </dl>
        <div className="crm-actions"><Link className="btn" href="/admin/customers">عرض العملاء</Link><button className="back" type="button" onClick={() => { setDone(null); setFile('') }}>استيراد ملف آخر</button></div>
      </section>
    )
  }

  return (
    <>
      <label className="crm-drop">
        <input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => pick(e.target.files?.[0])} disabled={!!busy} />
        <b>{file || 'اختر ملف «واصل» أو Excel أو CSV'}</b>
        <small>الرقم إجباري، والاسم والتصنيف والملاحظة وتاريخ آخر رسالة تُؤخذ إن وُجدت.</small>
      </label>
      {busy && <p className="crm-busy" role="status">{busy}</p>}
      {error && <p className="reg-warn" role="alert">{error}</p>}
      {preview && !busy && (
        <section className="crm-card">
          <h2>قبل الحفظ</h2>
          <p className="staff-note">قرأنا: {Object.entries(columns).map(([f, h]) => `${NAMES[f as Field]} ← «${h}»`).join(' · ')}</p>
          <dl className="crm-kv">
            <div><dt>أرقام جديدة</dt><dd>{fmt(preview.added)}</dd></div>
            <div><dt>موجودة وستُحدَّث (الاسم أو آخر رسالة)</dt><dd>{fmt(preview.updated)}</dd></div>
            <div><dt>موجودة بلا تغيير</dt><dd>{fmt(preview.unchanged)}</dd></div>
            <div><dt>ملاحظاتكم محفوظة كما هي</dt><dd>✓</dd></div>
            {preview.rejected.length > 0 && <div className="bad"><dt>مرفوضة (رقم ناقص)</dt><dd>{fmt(preview.rejected.length)}</dd></div>}
          </dl>
          {preview.linked > 0 && <p className="staff-note">{fmt(preview.linked)} منها مرتبط بحجوزات، وستظهر حالته تلقائيًّا.</p>}
          {preview.rejected.length > 0 && <details className="crm-rejected"><summary>الصفوف المرفوضة</summary><ul>{preview.rejected.slice(0, 50).map((r) => <li key={r.row}>صف {fmt(r.row)}: <span dir="ltr">{r.phone || '—'}</span></li>)}</ul></details>}
          <div className="crm-actions"><button className="btn" type="button" onClick={confirm} disabled={preview.added + preview.updated === 0}>استيراد {fmt(preview.added + preview.updated)} رقمًا</button></div>
        </section>
      )}
    </>
  )
}
