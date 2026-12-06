/**
 * The two-to-three-week field pilot. Measures are counts and durations only: what kind of thing happened,
 * how many, how long. Names, passport numbers and phones are never part of a measure, and long numbers are
 * scrubbed from the free-text notes staff leave.
 */
import type { Db } from './db'

export type PilotKind = 'ocr.read' | 'ocr.ok' | 'ocr.correction' | 'ocr.duplicate' | 'ocr.fail' | 'ocr.review' | 'note' | 'outside' | 'issue'
const KINDS: PilotKind[] = ['ocr.read', 'ocr.ok', 'ocr.correction', 'ocr.duplicate', 'ocr.fail', 'ocr.review', 'note', 'outside', 'issue']
/** Operational problems staff can tick in one tap. */
export const ISSUES = ['انقطاع الإنترنت', 'بطء البوابة أو توقفها', 'رمز التحقق لم يصل', 'صورة جواز غير واضحة', 'بيانات ناقصة من المعتمر', 'مشكلة طباعة']
const FAIL_REASONS = ['file', 'no_strip', 'partial']
/** Steps the office still does outside the system, offered as quick choices. */
export const OUTSIDE_STEPS = ['دفع رسوم التأشيرة', 'رمز التحقق على جوال آخر', 'إرسال الصور على واتساب', 'تعبئة بيانات يدويًا في البوابة', 'طباعة أو تصوير مستند', 'متابعة الحالة من البوابة']

const scrub = (s: string) => s.replace(/[A-Za-z]{0,3}\d[\d\s-]{3,}\d/g, '•••').replace(/\s+/g, ' ').trim().slice(0, 300)

export async function logPilot(db: Db, staffId: string | null, e: { kind: string; count?: number; ms?: number; label?: string; tripId?: string }, now: Date): Promise<{ ok: true } | { ok: false; error: 'invalid' }> {
  if (!KINDS.includes(e.kind as PilotKind)) return { ok: false, error: 'invalid' }
  const count = Number.isInteger(e.count) && e.count! >= 0 && e.count! <= 10_000 ? e.count! : 1
  const ms = Number.isInteger(e.ms) && e.ms! >= 0 && e.ms! < 86_400_000 ? e.ms! : null
  const label = e.label ? scrub(String(e.label)) : null
  if ((e.kind === 'note' || e.kind === 'outside' || e.kind === 'issue') && !label) return { ok: false, error: 'invalid' }
  if (e.kind === 'ocr.fail' && !FAIL_REASONS.includes(label ?? '')) return { ok: false, error: 'invalid' }
  await db.run('INSERT INTO pilot_events (id, kind, staff_id, trip_id, count, ms, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    crypto.randomUUID(), e.kind, staffId, e.tripId ?? null, count, ms, label, now.toISOString())
  return { ok: true }
}

const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const minutes = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 6000) / 10

export async function pilotReport(db: Db, range: { from: string; to: string }) {
  const from = `${range.from}T00:00:00`, to = `${range.to}T23:59:59.999Z`
  const sums = await db.all<{ kind: string; n: number; ms: number }>(
    'SELECT kind, SUM(count) AS n, COALESCE(SUM(ms), 0) AS ms FROM pilot_events WHERE created_at BETWEEN ? AND ? GROUP BY kind', from, to)
  const sum = (k: string) => sums.find((s) => s.kind === k)?.n ?? 0
  const read = sum('ocr.read'), ok = sum('ocr.ok')
  const readMs = sums.find((s) => s.kind === 'ocr.read')?.ms ?? 0

  // From queued to first submitted, per application; and per batch, from its first queue to its last submission.
  const apps = await db.all<{ id: string; batch: string | null; queued: string; submitted: string | null }>(
    `SELECT a.id, vb.name AS batch, a.created_at AS queued,
            (SELECT MIN(created_at) FROM visa_attempts t WHERE t.application_id = a.id AND t.to_status = 'submitted') AS submitted
     FROM visa_applications a LEFT JOIN visa_batches vb ON vb.id = a.batch_id WHERE a.created_at BETWEEN ? AND ?`, from, to)
  const done = apps.filter((a) => a.submitted)
  const durations = done.map((a) => minutes(a.queued, a.submitted!))
  const byBatch = new Map<string, typeof apps>()
  for (const a of apps) if (a.batch) byBatch.set(a.batch, [...(byBatch.get(a.batch) ?? []), a])
  const batches = [...byBatch].map(([name, list]) => {
    const sent = list.filter((a) => a.submitted)
    const first = list.map((a) => a.queued).sort()[0]
    const last = sent.map((a) => a.submitted!).sort().at(-1)
    return { name, pilgrims: list.length, submitted: sent.length, minutes: last ? minutes(first, last) : null }
  })

  const errors = await db.all<{ category: string; count: number }>(
    `SELECT json_extract(detail, '$.category') AS category, COUNT(*) AS count FROM visa_attempts
     WHERE event = 'failed' AND created_at BETWEEN ? AND ? GROUP BY category ORDER BY count DESC`, from, to)
  const unclear = (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM visa_attempts WHERE event IN ('uncertain', 'expired') AND created_at BETWEEN ? AND ?`, from, to))?.n ?? 0
  const outside = await db.all<{ label: string; count: number }>(
    `SELECT label, COUNT(*) AS count FROM pilot_events WHERE kind = 'outside' AND created_at BETWEEN ? AND ? GROUP BY label ORDER BY count DESC`, from, to)
  const failRows = await db.all<{ label: string; n: number }>(
    `SELECT label, SUM(count) AS n FROM pilot_events WHERE kind = 'ocr.fail' AND created_at BETWEEN ? AND ? GROUP BY label`, from, to)
  const failures = { file: 0, no_strip: 0, partial: 0 }
  for (const f of failRows) if (f.label in failures) failures[f.label as keyof typeof failures] = f.n
  const review = sums.find((s) => s.kind === 'ocr.review')
  const reviewSeconds = review?.n ? Math.round(review.ms / review.n / 1000) : 0
  const issues = await db.all<{ label: string; count: number }>(
    `SELECT label, COUNT(*) AS count FROM pilot_events WHERE kind = 'issue' AND created_at BETWEEN ? AND ? GROUP BY label ORDER BY count DESC`, from, to)
  // Time saved: the office's own estimate of minutes per passport by hand, against measured reading and review.
  const manual = Number((await db.first<{ value: string }>(`SELECT value FROM settings WHERE key = 'pilot_manual_minutes'`))?.value)
  const spentMinutes = (readMs + (review?.ms ?? 0)) / 60_000
  const saved = manual > 0 ? { manualMinutes: manual, passports: read, minutesSaved: Math.max(0, Math.round(manual * read - spentMinutes)) } : null
  const notes = await db.all<{ label: string; created_at: string }>(
    `SELECT label, created_at FROM pilot_events WHERE kind = 'note' AND created_at BETWEEN ? AND ? ORDER BY created_at DESC LIMIT 100`, from, to)

  return {
    ocr: { read, ok, rate: read ? Math.round((ok / read) * 100) / 100 : 0, corrections: sum('ocr.correction'), avgMsPerPassport: read ? Math.round(readMs / read) : 0, reviewSecondsPerPassport: reviewSeconds },
    failures, issues, saved,
    duplicates: sum('ocr.duplicate'),
    perPilgrim: { count: done.length, medianMinutes: median(durations), averageMinutes: durations.length ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10 : 0 },
    batches, errors, unclear, outside, notes,
  }
}
