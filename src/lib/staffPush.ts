import type { Role } from './auth'
import type { Db } from './db'
import { KIND_ROLES, getPrefs, prefKeyFor } from './inbox'
import type { NotificationKind } from './notifications'
import { getVapid, pushOne, validSubscription, type Fetcher, type PushSub } from './push'

/**
 * Push notices to staff phones (ADR-007). They share `push_subscriptions` with the pilgrims' phones; a staff
 * phone is a row with `staff_id` set, and the pilgrim sends never pick those rows (nor these sends a pilgrim's).
 * Who gets what follows the same role map as the inbox, then each staff member's own «ما يصلني» choices.
 * Sending never throws: a notice the phone missed is still waiting in the inbox.
 */

const TITLE = 'سراج الحرمين'
export const INBOX_URL = '/admin/notifications'

export type SendResult = { sent: number; failed: number; gone: number }
type StaffSub = { id: string; endpoint: string; p256dh: string; auth: string; staff_id: string }

/** Saves this browser as a phone of the signed-in staff member. One endpoint has one owner: the latest wins. */
export async function saveStaffSubscription(db: Db, sub: PushSub, staffId: string, now: Date): Promise<boolean> {
  const ok = validSubscription(sub)
  if (!ok || !staffId) return false
  const at = now.toISOString()
  await db.run(
    `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, booking_id, staff_id, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
       staff_id = excluded.staff_id, booking_id = NULL, updated_at = excluded.updated_at`,
    crypto.randomUUID(), ok.endpoint, ok.p256dh, ok.auth, staffId, at, at)
  return true
}

/**
 * Stops staff notices to devices of this staff member: one browser (its endpoint, at sign-out) or all of them
 * (a password change or reset, or a deactivated account, must cut off every device the old access could reach).
 */
export async function removeStaffDevices(db: Db, staffId: string, endpoint?: string): Promise<void> {
  if (!staffId) return
  if (endpoint !== undefined) {
    if (endpoint) await db.run('DELETE FROM push_subscriptions WHERE staff_id = ? AND endpoint = ?', staffId, endpoint)
    return
  }
  await db.run('DELETE FROM push_subscriptions WHERE staff_id = ?', staffId)
}

/** How many phones this staff member has turned notices on for. */
export async function staffDeviceCount(db: Db, staffId: string): Promise<number> {
  return (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM push_subscriptions WHERE staff_id = ?', staffId))?.n ?? 0
}

/** The phones of active staff (optionally only these roles / this one person). Pilgrim phones are never included. */
async function staffSubs(db: Db, opts: { roles?: Role[]; staffId?: string }): Promise<(StaffSub & { role: Role })[]> {
  const where: string[] = ['s.staff_id IS NOT NULL', 'st.active = 1']
  const params: unknown[] = []
  if (opts.roles) {
    if (!opts.roles.length) return []
    where.push(`st.role IN (${opts.roles.map(() => '?').join(', ')})`)
    params.push(...opts.roles)
  }
  if (opts.staffId) { where.push('s.staff_id = ?'); params.push(opts.staffId) }
  return db.all<StaffSub & { role: Role }>(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, s.staff_id, st.role FROM push_subscriptions s JOIN staff st ON st.id = s.staff_id
     WHERE ${where.join(' AND ')} ORDER BY s.created_at`, ...params)
}

async function sendAll(db: Db, subs: StaffSub[], data: string, fetcher?: Fetcher): Promise<SendResult> {
  const out: SendResult = { sent: 0, failed: 0, gone: 0 }
  if (!subs.length) return out
  const vapid = await getVapid(db)
  for (const s of subs) {
    const r = await pushOne(db, vapid, s, data, fetcher)
    if (r === 'sent') out.sent++; else if (r === 'gone') out.gone++; else out.failed++
  }
  return out
}

const message = (body: string, url: string) => JSON.stringify({ title: TITLE, body, url })

/**
 * A new notice of `kind` was recorded: tell the phones of every active staff member whose role may see that kind
 * and who left its switch on. Call it after the notice is saved, never inside the batch that saves it.
 */
export async function notifyStaff(db: Db, kind: NotificationKind, bookingId: string, text: string, now: Date, fetcher?: Fetcher): Promise<SendResult> {
  void bookingId; void now
  try {
    const subs = await staffSubs(db, { roles: KIND_ROLES[kind] ?? [] })
    const key = prefKeyFor(kind)
    const wants = new Map<string, boolean>()
    for (const id of new Set(subs.map((s) => s.staff_id))) {
      const prefs = await getPrefs(db, id)
      wants.set(id, key ? prefs.push[key] !== false : true)
    }
    return await sendAll(db, subs.filter((s) => wants.get(s.staff_id)), message(text, INBOX_URL), fetcher)
  } catch (e) {
    console.error('notifyStaff failed', kind, e)
    return { sent: 0, failed: 0, gone: 0 }
  }
}

/** A colleague handed a task to this staff member: tell their phones, if they want to know. */
export async function pushAssigned(db: Db, staffId: string, taskKey: string, byName: string, now: Date = new Date(), fetcher?: Fetcher): Promise<SendResult> {
  void taskKey; void now
  try {
    if (!(await getPrefs(db, staffId)).push.assigned) return { sent: 0, failed: 0, gone: 0 }
    const subs = await staffSubs(db, { staffId })
    return await sendAll(db, subs, message(`${byName} أسند إليك مهمة`, `${INBOX_URL}?tab=todo&who=mine`), fetcher)
  } catch (e) {
    console.error('pushAssigned failed', e)
    return { sent: 0, failed: 0, gone: 0 }
  }
}

/** One message to all of one staff member's phones (the morning digest). Never throws. */
export async function pushToStaff(db: Db, staffId: string, body: string, url: string = INBOX_URL, fetcher?: Fetcher): Promise<SendResult> {
  try {
    return await sendAll(db, await staffSubs(db, { staffId }), message(body, url), fetcher)
  } catch (e) {
    console.error('pushToStaff failed', e)
    return { sent: 0, failed: 0, gone: 0 }
  }
}

/**
 * Pushes the notices written for these bookings since `since` (an ISO time taken just before the change),
 * so call sites need not rebuild each notice's text. Never throws.
 */
export async function pushNewNotices(db: Db, bookingIds: string[], since: string, now: Date = new Date(), fetcher?: Fetcher): Promise<number> {
  if (!bookingIds.length) return 0
  try {
    const rows = await db.all<{ kind: NotificationKind; booking_id: string; text: string }>(
      `SELECT kind, booking_id, text FROM notifications WHERE created_at >= ? AND booking_id IN (${bookingIds.map(() => '?').join(',')}) ORDER BY created_at`,
      since, ...bookingIds)
    for (const r of rows) await notifyStaff(db, r.kind, r.booking_id, r.text, now, fetcher)
    return rows.length
  } catch (e) { console.error('pushNewNotices', e); return 0 }
}

/** A moment a little before now, to catch notices the database stamped with its own clock. */
export const noticeMark = (now: Date = new Date()) => new Date(now.getTime() - 2000).toISOString()
