import type { Db } from './db'
import { KIND_NAMES, type DocumentKind } from './documents'
import { VISA_NAMES, type VisaStatus } from './pipeline'

export interface ActivityEntry { at: string; who: string | null; text: string; action: string }
interface Raw { created_at: string; action: string; detail: string | null; who: string | null; name: string | null; kind: DocumentKind | null }

const money = (n: unknown) => Number(n).toLocaleString('en-US')
const ROOMS: Record<string, string> = { double: 'ثنائية', triple: 'ثلاثية', quad: 'رباعية', quint: 'خماسية' }

/** One log line in plain words. */
function describe(r: Raw): string {
  const d = (r.detail ? JSON.parse(r.detail) : {}) as Record<string, unknown>
  const note = d.note ? `: ${d.note}` : ''
  const person = r.name ?? 'المعتمر'
  switch (r.action) {
    case 'booking.payment': return `دفعة ${money(d.amount)} ريال ${d.method === 'cash' ? 'نقدًا' : 'فورًا'}، الباقي ${money(d.left)}${d.note ? ` (${d.note})` : ''}`
    case 'booking.refund': return `استرداد ${money(d.amount)} ريال ${d.method === 'cash' ? 'نقدًا' : 'تحويلًا'}${note}`
    case 'booking.originals_in': return `استلام ${d.count} من المستندات الأصلية`
    case 'booking.originals_out': return 'تسليم مستند أصلي لصاحبه'
    case 'booking.amount': return `تعديل المبلغ من ${d.from == null ? '—' : money(d.from)} إلى ${money(d.to)}${note}`
    case 'booking.room': return `نوع الغرفة: ${ROOMS[String(d.to)] ?? d.to}`
    case 'booking.cancelled': return `أُلغي الحجز${note}`
    case 'booking.expired': return 'انتهت مهلة الدفع وتحرّرت المقاعد'
    case 'booking.reopened': return 'أُعيد فتح الحجز بمهلة جديدة'
    case 'booking.code_reset': return 'أُنشئ رمز دخول جديد'
    case 'booking.login_unlocked': return 'فُتح دخول المعتمر بعد قفله'
    case 'booking.bus': return d.bus ? `حافلة ${d.bus}` : 'أُنزل الحجز من الحافلة'
    case 'booking.placement': return 'تحديث رقم الغرفة والحافلة'
    case 'booking.note': return `ملاحظة: ${d.text}`
    case 'booking.companion_added': return `أُضيف مرافق: ${d.name}`
    case 'booking.companion_removed': return `حُذف مرافق: ${d.name} (${d.note})`
    case 'pilgrim.room': return d.room ? `${person}: غرفة ${d.room}` : `${person}: أُخرج من الغرفة`
    case 'pilgrim.visa': return `${person}: التأشيرة ${VISA_NAMES[d.to as VisaStatus] ?? d.to}`
    case 'pilgrim.updated': return `تعديل بيانات ${person}`
    case 'document.accepted': return `${r.kind ? KIND_NAMES[r.kind] : 'مستند'} (${person}): قُبلت`
    case 'document.unclear': return `${r.kind ? KIND_NAMES[r.kind] : 'مستند'} (${person}): غير واضحة${note}`
    case 'document.uploaded_by_staff': return `${r.kind ? KIND_NAMES[r.kind] : 'مستند'} (${person}): رفعها الموظف`
    case 'pilgrim.completed': return `${person}: أكمل بياناته من «متابعة حجزي»`
    case 'booking.imported': return `استيراد ${d.created} حجز من قائمة${d.skipped ? `، وتخطّي ${d.skipped} محجوزين من قبل` : ''}`
    default: return r.action
  }
}

/** Everything staff did on a booking, its pilgrims and their documents, newest first, ending with the registration itself. */
export async function bookingActivity(db: Db, bookingId: string): Promise<ActivityEntry[]> {
  const booking = await db.first<{ created_at: string }>('SELECT created_at FROM bookings WHERE id = ?', bookingId)
  if (!booking) return []
  const rows = await db.all<Raw>(
    `SELECT * FROM (
       SELECT a.created_at, a.rowid AS seq, a.action, a.detail, s.name AS who, NULL AS name, NULL AS kind
       FROM audit_log a LEFT JOIN staff s ON s.id = a.staff_id WHERE a.entity = 'booking' AND a.entity_id = ?
       UNION ALL
       SELECT a.created_at, a.rowid, a.action, a.detail, s.name, p.name_ar, NULL
       FROM audit_log a JOIN pilgrims p ON p.id = a.entity_id LEFT JOIN staff s ON s.id = a.staff_id WHERE a.entity = 'pilgrim' AND p.booking_id = ?
       UNION ALL
       SELECT a.created_at, a.rowid, a.action, a.detail, s.name, p.name_ar, d.kind
       FROM audit_log a JOIN documents d ON d.id = a.entity_id JOIN pilgrims p ON p.id = d.pilgrim_id LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.entity = 'document' AND p.booking_id = ?)
     ORDER BY created_at DESC, seq DESC LIMIT 200`, bookingId, bookingId, bookingId)
  return [
    ...rows.map((r) => ({ at: r.created_at, who: r.who, text: describe(r), action: r.action })),
    { at: booking.created_at, who: null, text: 'سجّل المعتمر الحجز', action: 'booking.created' },
  ]
}

/** An internal note on a booking; pilgrims never see it. */
export async function addNote(db: Db, bookingId: string, text: string, staffId: string): Promise<{ ok: true } | { ok: false; error: 'invalid' | 'not_found' }> {
  const note = (text ?? '').trim()
  if (!note || note.length > 500) return { ok: false, error: 'invalid' }
  if (!(await db.first('SELECT 1 FROM bookings WHERE id = ?', bookingId))) return { ok: false, error: 'not_found' }
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.note', 'booking', ?, ?)`, crypto.randomUUID(), staffId, bookingId, JSON.stringify({ text: note }))
  return { ok: true }
}
