'use client'
import Link from 'next/link'
import { useMemo, useRef, useState } from 'react'
import { BATCH_FIELDS, FLAG_NAMES, checkRows, failureCounts, fromRead, toCells, type BatchField, type BatchRow } from '@/lib/passportBatch'

type Item = { row: BatchRow; read: BatchRow; include: boolean }
type Phase = { kind: 'idle' } | { kind: 'reading'; done: number; total: number } | { kind: 'saving'; step: string } | { kind: 'saved'; created: number; skipped: number; images: number; failedImages: number }

const NATIONALITIES = ['مصري', 'سوداني', 'سوري', 'أردني', 'فلسطيني', 'لبناني', 'يمني', 'عراقي', 'تونسي', 'مغربي', 'جزائري', 'ليبي', 'صومالي', 'هندي', 'باكستاني', 'بنغلاديشي', 'سريلانكي', 'نيبالي', 'فلبيني', 'إندونيسي', 'إيراني', 'تركي', 'أفغاني', 'إثيوبي', 'إريتري', 'نيجيري', 'كيني', 'قطري', 'سعودي', 'كويتي', 'بحريني', 'عُماني', 'إماراتي']

/**
 * Reads many passports on this computer (photos or PDFs, one passport per page), lays them out for review,
 * and books them into the trip through the list import. The images stay here unless the staff member keeps
 * them, in which case each goes to that pilgrim's documents like any passport image.
 */
export function BatchPassports({ tripId, departDate, today, onTrip }: { tripId: string; departDate: string; today: string; onTrip: { passport_no: string; nationality: string }[] }) {
  const input = useRef<HTMLInputElement>(null)
  const images = useRef(new Map<string, Blob>())
  const readAt = useRef(0)
  const [items, setItems] = useState<Item[]>([])
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [service, setService] = useState('trip_visa')
  const [keepImages, setKeepImages] = useState(true)
  const [error, setError] = useState('')
  const [timing, setTiming] = useState<{ ms: number; n: number; ok: number } | null>(null)

  const checked = useMemo(() => checkRows(items.map((i) => i.row), onTrip, departDate, today), [items, onTrip, departDate, today])

  async function readFiles(files: FileList) {
    setError('')
    const list = Array.from(files).slice(0, 120)
    const { createReader, pdfPages } = await import('@/lib/passportOcr')
    const started = performance.now()
    setPhase({ kind: 'reading', done: 0, total: list.length })
    const reader = await createReader()
    const out: Item[] = []
    let done = 0
    try {
      for (const file of list) {
        // One bad file never stops the rest: it becomes a row saying it could not be read.
        try {
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            for await (const { page, canvas } of pdfPages(file)) {
              const key = `${file.name}#${page}-${crypto.randomUUID().slice(0, 6)}`
              const row = fromRead(key, `${file.name} · صفحة ${page}`, await reader.read(canvas, today))
              const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
              canvas.width = 0; canvas.height = 0
              if (blob) images.current.set(key, blob)
              out.push({ row, read: row, include: true })
            }
          } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name)) {
            const key = `${file.name}-${crypto.randomUUID().slice(0, 6)}`
            const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
            const row = fromRead(key, file.name, await reader.read(bitmap, today))
            bitmap.close()
            images.current.set(key, file)
            out.push({ row, read: row, include: true })
          } else {
            const row = fromRead(`${file.name}-${crypto.randomUUID().slice(0, 6)}`, file.name, null, 'file')
            out.push({ row, read: row, include: false })
          }
        } catch {
          const row = fromRead(`${file.name}-${crypto.randomUUID().slice(0, 6)}`, file.name, null, 'file')
          out.push({ row, read: row, include: false })
        }
        done++
        setPhase({ kind: 'reading', done, total: list.length })
      }
    } finally {
      await reader.close()
    }
    const ms = Math.round(performance.now() - started)
    const ok = out.filter((i) => i.row.uncertain.length === 0).length
    setTiming({ ms, n: out.length, ok })
    void pilot({ kind: 'ocr.read', count: out.length, ms })
    void pilot({ kind: 'ocr.ok', count: ok })
    for (const [reason, count] of Object.entries(failureCounts(out.map((i) => i.row)))) if (count) void pilot({ kind: 'ocr.fail', count, label: reason })
    readAt.current = performance.now()
    setItems((prev) => {
      const next = [...prev, ...out]
      return next.map((it) => ({ ...it }))
    })
    setPhase({ kind: 'idle' })
  }

  function edit(key: string, field: keyof BatchRow, value: string) {
    setItems((prev) => prev.map((it) => it.row.key !== key ? it : {
      ...it, row: { ...it.row, [field]: value, uncertain: BATCH_FIELDS.includes(field as BatchField) && value ? it.row.uncertain.filter((f) => f !== field) : it.row.uncertain },
    }))
  }

  const corrections = items.reduce((n, it) => n + BATCH_FIELDS.filter((f) => it.read[f] && it.row[f] !== it.read[f]).length, 0)
  const chosen = checked.map((c, i) => ({ ...c, item: items[i] })).filter((c) => c.item.include)
  const blocked = chosen.filter((c) => c.flags.includes('dup_batch') || c.flags.includes('dup_trip') || !c.row.passport_no || !c.row.name_en)
  const dupCount = checked.filter((c) => c.flags.includes('dup_batch') || c.flags.includes('dup_trip')).length

  async function save() {
    if (!chosen.length || blocked.length) return
    setError('')
    setPhase({ kind: 'saving', step: 'الحجز' })
    const rows = chosen.map((c) => c.row)
    const res = await fetch('/admin/bookings/import/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tripId, service, cells: toCells(rows) }) }).catch(() => null)
    const data = res ? await res.json().catch(() => null) : null
    if (!data?.ok) { setPhase({ kind: 'idle' }); setError(data?.error === 'trip_full' ? `لا يتسع المكان. المتبقي ${data.seatsLeft} مقعد.` : 'لم يُحفظ شيء. راجع البيانات وحاول مرة أخرى.'); return }
    let sent = 0, failed = 0
    if (keepImages) {
      const byLine = new Map<number, string>((data.ids as { line: number; pilgrimId: string }[]).map((x) => [x.line, x.pilgrimId]))
      for (let i = 0; i < rows.length; i++) {
        const pilgrimId = byLine.get(i + 2), blob = images.current.get(rows[i].key)
        if (!pilgrimId || !blob) continue
        setPhase({ kind: 'saving', step: `صورة ${i + 1} من ${rows.length}` })
        const form = new FormData(); form.set('pilgrimId', pilgrimId); form.set('kind', 'passport'); form.set('file', blob, 'passport.jpg')
        const up = await fetch('/admin/documents/upload', { method: 'POST', body: form }).catch(() => null)
        if (up?.ok) sent++; else failed++
      }
    }
    void pilot({ kind: 'ocr.correction', count: corrections })
    if (readAt.current) void pilot({ kind: 'ocr.review', count: rows.length, ms: Math.round(performance.now() - readAt.current) })
    if (dupCount) void pilot({ kind: 'ocr.duplicate', count: dupCount })
    images.current.clear()
    setItems([])
    setPhase({ kind: 'saved', created: data.created, skipped: data.skipped.length, images: sent, failedImages: failed })
  }

  return (
    <section className="batch">
      <div className="adm-form batch-pick">
        <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { if (e.target.files?.length) void readFiles(e.target.files); e.target.value = '' }} />
        <button type="button" className="btn" disabled={phase.kind !== 'idle'} onClick={() => input.current?.click()}>اختر صور أو ملفات PDF للجوازات</button>
        <p className="reg-hint">صفحة البيانات كاملة لكل جواز، وفي ملف PDF جواز في كل صفحة. القراءة تتم على هذا الجهاز، ولا يُرفع شيء قبل الحفظ.</p>
        {phase.kind === 'reading' && <p className="adm-ok" role="status">نقرأ {phase.done} من {phase.total}…</p>}
        <p className="reg-hint">حتى 120 ملفًا في المرة. الملف الذي لا يُفتح يظهر صفًا مستقلًا ولا يوقف الباقي.</p>
        {timing && phase.kind === 'idle' && items.length > 0 && <p className="reg-hint">قُرئ {timing.n} في {(timing.ms / 1000).toFixed(1)} ثانية · {timing.ok} كاملة بلا حقول غير مؤكدة.</p>}
      </div>

      {error && <p className="reg-warn" role="alert">{error}</p>}
      {phase.kind === 'saved' && (
        <p className="adm-ok" role="status">
          حُجز {phase.created}{phase.skipped ? `، وتُرك ${phase.skipped} لأنه محجوز من قبل` : ''}.{phase.images ? ` حُفظت صور الجوازات في المستندات (${phase.images}).` : ''}{phase.failedImages ? ` تعذّر حفظ ${phase.failedImages} صورة، ارفعها من صفحة الحجز.` : ''}{' '}
          <Link href="/admin/visa">افتح مركز التأشيرات</Link>
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="batch-wrap">
            <table className="batch-table">
              <thead><tr><th /><th>المصدر</th><th>الاسم بالعربي</th><th>الاسم بالإنجليزية <small>راجعه دائمًا</small></th><th>رقم الجواز</th><th>الجنسية</th><th>الجنس</th><th>الميلاد</th><th>انتهاء الجواز</th><th>ملاحظات</th></tr></thead>
              <tbody>
                {checked.map(({ row, flags }, i) => {
                  const u = (f: BatchField) => (row.uncertain.includes(f) ? 'unsure' : undefined)
                  return (
                    <tr key={row.key} className={items[i].include ? undefined : 'off'}>
                      <td><input type="checkbox" aria-label="ضمن الحفظ" checked={items[i].include} onChange={(e) => setItems((prev) => prev.map((it) => it.row.key === row.key ? { ...it, include: e.target.checked } : it))} /></td>
                      <td className="src">{row.source}</td>
                      <td><input value={row.name_ar} onChange={(e) => edit(row.key, 'name_ar', e.target.value)} placeholder="اختياري" aria-label="الاسم بالعربي" /></td>
                      <td><input className={u('name_en')} dir="ltr" value={row.name_en} onChange={(e) => edit(row.key, 'name_en', e.target.value.toUpperCase())} aria-label="الاسم بالإنجليزية" /></td>
                      <td><input className={u('passport_no')} dir="ltr" value={row.passport_no} onChange={(e) => edit(row.key, 'passport_no', e.target.value.toUpperCase().replace(/\s/g, ''))} aria-label="رقم الجواز" /></td>
                      <td><select className={u('nationality')} value={row.nationality} onChange={(e) => edit(row.key, 'nationality', e.target.value)} aria-label="الجنسية">
                        <option value="">—</option>{[...new Set([row.nationality, ...NATIONALITIES].filter(Boolean))].map((n) => <option key={n}>{n}</option>)}</select></td>
                      <td><select className={u('gender')} value={row.gender} onChange={(e) => edit(row.key, 'gender', e.target.value)} aria-label="الجنس"><option value="">—</option><option value="male">ذكر</option><option value="female">أنثى</option></select></td>
                      <td><input className={u('birth_date')} type="date" value={row.birth_date} onChange={(e) => edit(row.key, 'birth_date', e.target.value)} aria-label="تاريخ الميلاد" /></td>
                      <td><input className={u('passport_expiry')} type="date" value={row.passport_expiry} onChange={(e) => edit(row.key, 'passport_expiry', e.target.value)} aria-label="انتهاء الجواز" /></td>
                      <td>{flags.map((f) => <span key={f} className={`flag flag-${f}`}>{FLAG_NAMES[f]}</span>)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="visa-bar batch-save">
            <label className="f">الخدمة
              <select value={service} onChange={(e) => setService(e.target.value)}><option value="trip_visa">رحلة مع تأشيرة</option><option value="trip">رحلة بدون تأشيرة</option><option value="visa_only">تأشيرة فقط</option></select>
            </label>
            <label className="batch-keep"><input type="checkbox" checked={keepImages} onChange={(e) => setKeepImages(e.target.checked)} /> احفظ صورة كل جواز في مستندات صاحبه</label>
            <button type="button" className="btn" disabled={!chosen.length || blocked.length > 0 || phase.kind !== 'idle'} onClick={save}>
              {phase.kind === 'saving' ? `جارٍ الحفظ: ${phase.step}` : `احجز ${chosen.length} في الرحلة`}
            </button>
            {blocked.length > 0 && <small className="reg-warn">أزل علامة الصفوف المكررة أو التي بلا رقم جواز ({blocked.length}).</small>}
            <small className="reg-hint">الحقول الملوّنة لم يؤكدها الشريط الآلي، والاسم لا رقم تحقق له: طابقها مع الجواز. الاسم العربي الفارغ يُحفظ بالإنجليزي ويُكمل لاحقًا. كل حجز يدخل «بانتظار الدفع».</small>
          </div>
        </>
      )}
    </section>
  )
}

async function pilot(event: { kind: string; count: number; ms?: number; label?: string }) {
  await fetch('/admin/pilot/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event) }).catch(() => null)
}
