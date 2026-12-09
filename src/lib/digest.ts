import type { Role } from './auth'
import type { Db } from './db'
import { getPrefs, inboxCounts, pruneAssignments } from './inbox'
import type { Fetcher } from './push'
import { INBOX_URL, pushToStaff } from './staffPush'
import { qatarDate } from './trips'

/**
 * The morning digest (ADR-007): once a day, in the hour that starts at 08:00 Qatar time, each active owner or
 * booking staff member who wants it gets one push summing up what waits in their inbox. Nothing waiting, nothing sent.
 */

/** True in the hour that starts at 08:00 Qatar time (the cron runs hourly in UTC). */
export function isDigestHour(now: Date): boolean {
  return new Date(now.getTime() + 3 * 3600_000).getUTCHours() === 8
}

/** Arabic counted noun: «مستند واحد»، «مستندان»، «3 مستندات»، «11 مستندًا»، «100 مستند». */
type Forms = { one: string; two: string; few: string; many: string; hundred: string }
export function counted(n: number, f: Forms): string {
  if (n === 1) return f.one
  if (n === 2) return f.two
  const r = n % 100
  if (r >= 3 && r <= 10) return `${n} ${f.few}`
  if (r >= 11) return `${n} ${f.many}`
  return `${n} ${f.hundred}`
}

const DOCS: Forms = { one: 'مستند واحد للمراجعة', two: 'مستندان للمراجعة', few: 'مستندات للمراجعة', many: 'مستندًا للمراجعة', hundred: 'مستند للمراجعة' }
const HOLDS: Forms = { one: 'مهلة دفع واحدة', two: 'مهلتا دفع', few: 'مهل دفع', many: 'مهلة دفع', hundred: 'مهلة دفع' }
const QUOTES: Forms = { one: 'انطباع واحد للنشر', two: 'انطباعان للنشر', few: 'انطباعات للنشر', many: 'انطباعًا للنشر', hundred: 'انطباع للنشر' }
const PASSPORTS: Forms = { one: 'تنبيه جواز واحد', two: 'تنبيها جواز', few: 'تنبيهات جوازات', many: 'تنبيه جواز', hundred: 'تنبيه جواز' }
const MINE: Forms = { one: 'مهمة واحدة مسندة إليك', two: 'مهمتان مسندتان إليك', few: 'مهام مسندة إليك', many: 'مهمة مسندة إليك', hundred: 'مهمة مسندة إليك' }
const UNREAD: Forms = { one: 'إشعار واحد جديد', two: 'إشعاران جديدان', few: 'إشعارات جديدة', many: 'إشعارًا جديدًا', hundred: 'إشعار جديد' }

type Counts = Awaited<ReturnType<typeof inboxCounts>>

/** «صباح الخير — 3 مستندات للمراجعة · مهلتا دفع · مهمة واحدة مسندة إليك», or null when nothing waits. */
export function digestText(c: Counts): string | null {
  if (c.tasks + c.unread === 0) return null
  const by = c.byKind as Record<string, number>
  const parts = ([[by.doc, DOCS], [by.hold, HOLDS], [by.quote, QUOTES], [by.passport, PASSPORTS], [c.mine, MINE], [c.unread, UNREAD]] as [number | undefined, Forms][])
    .filter(([n]) => (n ?? 0) > 0)
    .map(([n, f]) => counted(n!, f))
  return parts.length ? `صباح الخير — ${parts.join(' · ')}` : null
}

export type DigestSummary = { pruned: number; sent: { staffId: string; text: string; devices: number }[]; skipped: string[] }

export async function sendMorningDigest(db: Db, now: Date, fetcher?: Fetcher): Promise<DigestSummary | null> {
  if (!isDigestHour(now)) return null
  const today = qatarDate(now)
  const summary: DigestSummary = { pruned: 0, sent: [], skipped: [] }
  try {
    summary.pruned = await pruneAssignments(db, now)
  } catch (e) { console.error('pruneAssignments failed', e) }
  const staff = await db.all<{ id: string; role: Role }>(
    `SELECT id, role FROM staff WHERE active = 1 AND role IN ('admin', 'booking') AND (digest_sent_on IS NULL OR digest_sent_on <> ?) ORDER BY id`, today)
  for (const s of staff) {
    try {
      if (!(await getPrefs(db, s.id)).digest) { summary.skipped.push(s.id); continue }
      const text = digestText(await inboxCounts(db, s, now))
      if (text) {
        const r = await pushToStaff(db, s.id, text, INBOX_URL, fetcher)
        summary.sent.push({ staffId: s.id, text, devices: r.sent })
      } else summary.skipped.push(s.id)
      // Marked even with nothing to say or no phone, so it is once a day at most.
      await db.run('UPDATE staff SET digest_sent_on = ? WHERE id = ?', today, s.id)
    } catch (e) { console.error('morning digest failed for', s.id, e) }
  }
  return summary
}
