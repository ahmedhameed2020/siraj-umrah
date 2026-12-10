import type { Role } from './auth'
import type { Db, SqlStatement } from './db'
import { KIND_NAMES, type DocumentKind } from './documents'
import { NOTIFICATION_KINDS, type NotificationKind } from './notifications'
import { money } from './format'
import { gateName } from './lost'
import { SEAT_HOLDING, qatarDate } from './trips'

/*
 * The staff inbox (ADR-007). «يحتاج قرارك» tasks are computed from live data on every read, so doing the real
 * work removes them; a task can be handed to one colleague through task_assignments. «للعلم» notices are the
 * notifications table, read per staff member through notification_reads. One role map decides who sees what.
 */

export type TaskKind = 'lost' | 'doc' | 'hold' | 'quote' | 'passport' | 'receipt'
export const TASK_KINDS: TaskKind[] = ['lost', 'doc', 'hold', 'quote', 'passport', 'receipt']

export interface Task {
  key: string; kind: TaskKind; bookingId: string; number: string; title: string; detail: string; at: string
  href: string; phone: string | null; assignee: { id: string; name: string } | null; note: string | null
  /** Quotes only: the stars, so the page offers «انشر» only where publishing is allowed (4+). */
  rating?: number
}
export interface FyiItem { id: string; kind: NotificationKind; booking_id: string; number: string; text: string; created_at: string; read: boolean }
export interface FyiGroup { kind: NotificationKind; day: string; items: FyiItem[] }

/** Same shape as admin's ActionResult, with the errors delegation can give. */
export type InboxResult = { ok: true } | { ok: false; error: 'invalid' | 'not_found' | 'bad_assignee' | 'forbidden' }

export interface NotifyPrefs {
  push: { new_booking: boolean; docs: boolean; cancelled: boolean; money: boolean; assigned: boolean }
  digest: boolean
}
export const DEFAULT_PREFS: NotifyPrefs = {
  push: { new_booking: true, docs: true, cancelled: true, money: true, assigned: true },
  digest: true,
}

const OFFICE: Role[] = ['admin', 'booking']

/** Money is for the admin; the rest for the office. Supervisors see no notices until trips name their supervisor. */
export const KIND_ROLES: Record<NotificationKind, Role[]> = {
  'booking.created': OFFICE,
  'document.uploaded': OFFICE,
  'booking.expired': OFFICE,
  'booking.cancelled': OFFICE,
  'document.reuploaded': OFFICE,
  'payment.recorded': ['admin'],
  'referral.booked': OFFICE,
  'quote.submitted': OFFICE,
}
/**
 * A lost pilgrim (ADR-009) is everyone's task, supervisors included; it is the only task they get.
 * A transfer receipt (ADR-010) is money, so the admin's alone.
 */
export const TASK_ROLES: Record<TaskKind, Role[]> = {
  lost: ['admin', 'booking', 'supervisor'], doc: OFFICE, hold: OFFICE, quote: OFFICE, passport: OFFICE, receipt: ['admin'],
}

export function canSeeKind(role: Role, kind: NotificationKind): boolean {
  return KIND_ROLES[kind]?.includes(role) ?? false
}

const visibleKinds = (role: Role) => NOTIFICATION_KINDS.filter((k) => canSeeKind(role, k))

/** Which push preference governs a notice kind. */
export function prefKeyFor(kind: NotificationKind): keyof NotifyPrefs['push'] {
  switch (kind) {
    case 'document.uploaded': case 'document.reuploaded': return 'docs'
    case 'booking.cancelled': case 'booking.expired': return 'cancelled'
    case 'payment.recorded': return 'money'
    default: return 'new_booking' // booking.created, referral.booked, quote.submitted
  }
}

// ---------- Tasks ----------

const HOLD_HOURS = 24
const KEY = /^(lost|doc|hold|quote|passport|receipt):([A-Za-z0-9-]{1,64})$/

type TaskBase = Omit<Task, 'assignee' | 'note'>

/** The live tasks of one kind, or only the one with this id. */
async function tasksOf(db: Db, kind: TaskKind, now: Date, id?: string): Promise<TaskBase[]> {
  const only = id === undefined ? '' : ' AND x.id = ?'
  const extra = id === undefined ? [] : [id]
  switch (kind) {
    case 'lost': {
      const rows = await db.all<{ id: string; booking_id: string; number: string; name: string; phone: string | null; bus_no: number | null; gate: string | null; created_at: string }>(
        `SELECT x.id, x.booking_id, b.number, COALESCE(p.name_ar, l.name_ar, '') AS name, COALESCE(p.phone, l.phone) AS phone, x.bus_no, x.gate, x.created_at
         FROM lost_alerts x JOIN bookings b ON b.id = x.booking_id
         LEFT JOIN pilgrims p ON p.id = x.pilgrim_id LEFT JOIN pilgrims l ON l.booking_id = x.booking_id AND l.is_lead = 1
         WHERE x.resolved_at IS NULL${only}`, ...extra)
      return rows.map((r) => ({
        key: `lost:${r.id}`, kind, bookingId: r.booking_id, number: r.number, title: 'معتمر تائه',
        detail: [r.name, r.bus_no ? `باص ${r.bus_no}` : '', gateName(r.gate) ?? ''].filter(Boolean).join(' · '),
        at: r.created_at, href: '/admin/lost', phone: r.phone,
      }))
    }
    case 'doc': {
      const rows = await db.all<{ id: string; kind: DocumentKind; booking_id: string; number: string; name_ar: string; created_at: string }>(
        `SELECT x.id, x.kind, b.id AS booking_id, b.number, p.name_ar, x.created_at
         FROM documents x JOIN pilgrims p ON p.id = x.pilgrim_id JOIN bookings b ON b.id = p.booking_id
         WHERE x.status = 'uploaded' AND b.status IN ${SEAT_HOLDING}${only}`, ...extra)
      return rows.map((r) => ({
        key: `doc:${r.id}`, kind, bookingId: r.booking_id, number: r.number, title: `مستند للمراجعة: ${KIND_NAMES[r.kind] ?? r.kind}`,
        detail: r.name_ar, at: r.created_at, href: `/admin/bookings/${r.booking_id}?tab=docs`, phone: null,
      }))
    }
    case 'hold': {
      const horizon = new Date(now.getTime() + HOLD_HOURS * 3600_000).toISOString()
      const rows = await db.all<{ id: string; number: string; lead_name: string; phone: string | null; hold_until: string }>(
        `SELECT x.id, x.number, l.name_ar AS lead_name, l.phone, x.hold_until
         FROM bookings x JOIN pilgrims l ON l.booking_id = x.id AND l.is_lead = 1
         WHERE x.status = 'pending' AND x.hold_until IS NOT NULL AND x.hold_until <= ?
           AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = x.id AND p.status = 'confirmed')${only}`, horizon, ...extra)
      const nowIso = now.toISOString()
      return rows.map((r) => ({
        key: `hold:${r.id}`, kind, bookingId: r.id, number: r.number,
        title: r.hold_until <= nowIso ? 'انتهت مهلة الدفع' : 'مهلة الدفع تقترب',
        detail: r.lead_name, at: r.hold_until, href: `/admin/bookings/${r.id}`, phone: r.phone,
      }))
    }
    case 'quote': {
      const rows = await db.all<{ id: string; booking_id: string; number: string; first_name: string; rating: number; updated_at: string }>(
        `SELECT x.id, x.booking_id, b.number, x.first_name, x.rating, x.updated_at
         FROM pilgrim_quotes x JOIN bookings b ON b.id = x.booking_id
         WHERE x.status = 'new' AND x.consent = 1${only}`, ...extra)
      return rows.map((r) => ({
        key: `quote:${r.id}`, kind, bookingId: r.booking_id, number: r.number, title: 'انطباع ينتظر النشر',
        detail: `${r.first_name} · ★${r.rating}`, rating: r.rating, at: r.updated_at, href: '/admin/quotes', phone: null,
      }))
    }
    case 'passport': {
      const rows = await db.all<{ id: string; booking_id: string; number: string; name_ar: string; passport_expiry: string; created_at: string }>(
        `SELECT x.id, b.id AS booking_id, b.number, x.name_ar, x.passport_expiry, x.created_at
         FROM pilgrims x JOIN bookings b ON b.id = x.booking_id
         WHERE x.passport_warning = 1 AND b.status IN ${SEAT_HOLDING}${only}`, ...extra)
      return rows.map((r) => ({
        key: `passport:${r.id}`, kind, bookingId: r.booking_id, number: r.number, title: 'جواز ينتهي قبل موعده',
        detail: `${r.name_ar} · ينتهي ${r.passport_expiry}`, at: r.created_at, href: `/admin/bookings/${r.booking_id}`, phone: null,
      }))
    }
    case 'receipt': {
      const rows = await db.all<{ id: string; booking_id: string; number: string; lead_name: string | null; phone: string | null; amount: number | null; created_at: string }>(
        `SELECT x.id, x.booking_id, b.number, l.name_ar AS lead_name, l.phone, x.amount, x.created_at
         FROM payment_claims x JOIN bookings b ON b.id = x.booking_id LEFT JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
         WHERE x.status = 'new'${only}`, ...extra)
      return rows.map((r) => ({
        key: `receipt:${r.id}`, kind, bookingId: r.booking_id, number: r.number, title: `إيصال تحويل: ${r.lead_name ?? ''}`.trim(),
        detail: r.amount ? `المبلغ المذكور ${money(r.amount)} ر.ق` : 'لم يذكر المبلغ',
        at: r.created_at, href: `/admin/bookings/${r.booking_id}?tab=pay`, phone: r.phone,
      }))
    }
  }
}

/** The tasks this staff member's role can act on: a lost pilgrim always first, then the ones handed to them, then the oldest. */
export async function listTasks(db: Db, staff: { id: string; role: Role }, now: Date): Promise<Task[]> {
  const kinds = TASK_KINDS.filter((k) => TASK_ROLES[k].includes(staff.role))
  if (!kinds.length) return []
  const [lists, assigned] = await Promise.all([
    Promise.all(kinds.map((k) => tasksOf(db, k, now))),
    db.all<{ task_key: string; assigned_to: string; name: string; note: string | null }>(
      `SELECT a.task_key, a.assigned_to, s.name, a.note FROM task_assignments a JOIN staff s ON s.id = a.assigned_to`),
  ])
  const byKey = new Map(assigned.map((a) => [a.task_key, a]))
  const tasks: Task[] = lists.flat().map((t) => {
    const a = byKey.get(t.key)
    return { ...t, assignee: a ? { id: a.assigned_to, name: a.name } : null, note: a?.note ?? null }
  })
  const mine = (t: Task) => (t.assignee?.id === staff.id ? 0 : 1)
  const lost = (t: Task) => (t.kind === 'lost' ? 0 : 1)
  return tasks.sort((x, y) => lost(x) - lost(y) || mine(x) - mine(y) || (x.at < y.at ? -1 : x.at > y.at ? 1 : x.key < y.key ? -1 : 1))
}

/**
 * Hands a task to a colleague (or to oneself), or takes it back when `to` is null. The assignee must be active
 * and allowed to see that kind of task; the one assigning too. Every change is logged.
 */
export async function assignTask(
  db: Db, key: string, to: string | null, by: { id: string; role: Role }, note: string, now: Date,
): Promise<InboxResult> {
  const m = KEY.exec(String(key ?? ''))
  const text = String(note ?? '').trim()
  if (!m || text.length > 500) return { ok: false, error: 'invalid' }
  const kind = m[1] as TaskKind
  if (!TASK_ROLES[kind].includes(by.role)) return { ok: false, error: 'forbidden' }
  if (!(await tasksOf(db, kind, now, m[2])).length) return { ok: false, error: 'not_found' }
  const at = now.toISOString()
  const had = `EXISTS (SELECT 1 FROM task_assignments WHERE task_key = ?)`

  if (to === null) {
    const prior = await db.first<{ assigned_to: string }>('SELECT assigned_to FROM task_assignments WHERE task_key = ?', key)
    await db.batch([
      { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) SELECT ?, ?, 'task.unassigned', 'task', ?, ?, ? WHERE ${had}`,
        params: [crypto.randomUUID(), by.id, key, JSON.stringify({ from: prior?.assigned_to ?? null }), at, key] },
      { sql: 'DELETE FROM task_assignments WHERE task_key = ?', params: [key] },
    ])
    return { ok: true }
  }

  const assignee = await db.first<{ role: Role; active: number }>('SELECT role, active FROM staff WHERE id = ?', String(to))
  if (!assignee || !assignee.active || !TASK_ROLES[kind].includes(assignee.role)) return { ok: false, error: 'bad_assignee' }
  const prior = await db.first<{ assigned_to: string }>('SELECT assigned_to FROM task_assignments WHERE task_key = ?', key)
  const statements: SqlStatement[] = [
    { sql: `INSERT INTO task_assignments (task_key, assigned_to, assigned_by, note, at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (task_key) DO UPDATE SET assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by,
              note = excluded.note, at = excluded.at`,
      params: [key, to, by.id, text || null, at] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, 'task.assigned', 'task', ?, ?, ?)`,
      params: [crypto.randomUUID(), by.id, key, JSON.stringify({ to, from: prior?.assigned_to ?? null, note: text || undefined }), at] },
  ]
  await db.batch(statements)
  return { ok: true }
}

/** Removes hand-overs whose task is done or gone. Returns how many. */
export async function pruneAssignments(db: Db, now: Date): Promise<number> {
  const rows = await db.all<{ task_key: string }>('SELECT task_key FROM task_assignments')
  if (!rows.length) return 0
  const live = new Set((await Promise.all(TASK_KINDS.map((k) => tasksOf(db, k, now)))).flat().map((t) => t.key))
  const stale = rows.map((r) => r.task_key).filter((k) => !live.has(k))
  if (!stale.length) return 0
  const results = await db.batch(stale.map((k) => ({ sql: 'DELETE FROM task_assignments WHERE task_key = ?', params: [k] })))
  return results.reduce((n, r) => n + r.changes, 0)
}

// ---------- Notices ----------

const UNREAD_DAYS = 30
const READ_DAYS = 14
const DAY_MS = 86_400_000
const placeholders = (n: number) => Array(n).fill('?').join(', ')

/**
 * Notices this staff member's role may see. Unread: from the last 30 days unless `days` says otherwise.
 * Read: the ones they ticked in the last 14 days unless `days` says otherwise. Newest first.
 */
export async function listFyi(
  db: Db, staff: { id: string; role: Role }, opts: { read: boolean; days?: number; now?: Date },
): Promise<FyiItem[]> {
  const kinds = visibleKinds(staff.role)
  if (!kinds.length) return []
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - (opts.days ?? (opts.read ? READ_DAYS : UNREAD_DAYS)) * DAY_MS).toISOString()
  const read = opts.read
    ? `EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.staff_id = ? AND r.at >= ?)`
    : `NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.staff_id = ?) AND n.created_at >= ?`
  const rows = await db.all<Omit<FyiItem, 'read'>>(
    `SELECT n.id, n.kind, n.booking_id, b.number, n.text, n.created_at FROM notifications n JOIN bookings b ON b.id = n.booking_id
     WHERE n.kind IN (${placeholders(kinds.length)}) AND ${read}
     ORDER BY n.created_at DESC, n.rowid DESC LIMIT 300`, ...kinds, staff.id, since)
  return rows.map((r) => ({ ...r, read: opts.read }))
}

/** Same kind on the same Qatar day, next to each other, become one group. Keeps the order it is given. */
export function groupFyi(items: FyiItem[]): FyiGroup[] {
  const groups: FyiGroup[] = []
  for (const item of items) {
    const day = qatarDate(new Date(item.created_at))
    const last = groups[groups.length - 1]
    if (last && last.kind === item.kind && last.day === day) last.items.push(item)
    else groups.push({ kind: item.kind, day, items: [item] })
  }
  return groups
}

export async function markRead(db: Db, staffId: string, ids: string[], now: Date): Promise<void> {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))]
  if (!unique.length) return
  await db.batch(unique.map((id) => ({
    sql: `INSERT OR IGNORE INTO notification_reads (staff_id, notification_id, at) SELECT ?, id, ? FROM notifications WHERE id = ?`,
    params: [staffId, now.toISOString(), id],
  })))
}

/** Ticks every notice this staff member's role can see. */
export async function markAllRead(db: Db, staff: { id: string; role: Role }, now: Date): Promise<void> {
  const kinds = visibleKinds(staff.role)
  if (!kinds.length) return
  await db.run(
    `INSERT OR IGNORE INTO notification_reads (staff_id, notification_id, at)
     SELECT ?, n.id, ? FROM notifications n WHERE n.kind IN (${placeholders(kinds.length)})
       AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.staff_id = ?)`,
    staff.id, now.toISOString(), ...kinds, staff.id)
}

export async function inboxCounts(
  db: Db, staff: { id: string; role: Role }, now: Date,
): Promise<{ tasks: number; mine: number; unread: number; byKind: Record<TaskKind, number> }> {
  const tasks = await listTasks(db, staff, now)
  const byKind: Record<TaskKind, number> = { lost: 0, doc: 0, hold: 0, quote: 0, passport: 0, receipt: 0 }
  for (const t of tasks) byKind[t.kind]++
  const kinds = visibleKinds(staff.role)
  const since = new Date(now.getTime() - UNREAD_DAYS * DAY_MS).toISOString()
  const unread = !kinds.length ? 0 : (await db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM notifications n WHERE n.kind IN (${placeholders(kinds.length)}) AND n.created_at >= ?
       AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.staff_id = ?)`,
    ...kinds, since, staff.id))!.n
  return { tasks: tasks.length, mine: tasks.filter((t) => t.assignee?.id === staff.id).length, unread, byKind }
}

// ---------- Preferences ----------

function mergePrefs(raw: unknown): NotifyPrefs {
  const out: NotifyPrefs = { push: { ...DEFAULT_PREFS.push }, digest: DEFAULT_PREFS.digest }
  if (!raw || typeof raw !== 'object') return out
  const r = raw as { push?: Record<string, unknown>; digest?: unknown }
  if (r.push && typeof r.push === 'object') {
    for (const k of Object.keys(out.push) as (keyof NotifyPrefs['push'])[]) {
      if (typeof r.push[k] === 'boolean') out.push[k] = r.push[k] as boolean
    }
  }
  if (typeof r.digest === 'boolean') out.digest = r.digest
  return out
}

/** What this staff member wants to receive: their stored choices over the defaults; anything unreadable is a default. */
export async function getPrefs(db: Db, staffId: string): Promise<NotifyPrefs> {
  const row = await db.first<{ notify_prefs: string | null }>('SELECT notify_prefs FROM staff WHERE id = ?', staffId)
  if (!row?.notify_prefs) return mergePrefs(null)
  try { return mergePrefs(JSON.parse(row.notify_prefs)) } catch { return mergePrefs(null) }
}

export async function savePrefs(db: Db, staffId: string, prefs: NotifyPrefs): Promise<void> {
  await db.run('UPDATE staff SET notify_prefs = ? WHERE id = ?', JSON.stringify(mergePrefs(prefs)), staffId)
}
