import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, cancelMany, markPaid, recordPayment } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { reviewDocument, saveDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import {
  DEFAULT_PREFS, KIND_ROLES, assignTask, canSeeKind, getPrefs, groupFyi, inboxCounts, listFyi, listTasks, markAllRead, markRead,
  prefKeyFor, pruneAssignments, savePrefs, type FyiItem,
} from '@/lib/inbox'
import { listNotifications } from '@/lib/notifications'
import { saveQuote } from '@/lib/quotes'
import { ensureReferralCode } from '@/lib/referrals'
import { createBooking } from '@/lib/registration'
import { addStaff, createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-05T08:00:00Z')
const LATER = new Date('2026-12-05T09:00:00Z')
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1])

let db: Db
let admin: { id: string; role: 'admin' }
let clerk: { id: string; role: 'booking' }
let clerk2: { id: string; role: 'booking' }
let sup: { id: string; role: 'supervisor' }
let n = 0

const staff = async (name: string, role: 'booking' | 'supervisor') => {
  const r = await addStaff(db, { name, email: `${name}-${++n}@example.com`, role, password: 'a-long-passphrase' }, admin.id)
  if (!r.ok) throw new Error('staff')
  return r.id
}
const book = async (o: { at?: Date; name?: string; expiry?: string; phone?: string; coupon?: string } = {}) => {
  const r = await createBooking(db, registration({
    lead: person({ passport_no: passportNo(++n), name_ar: o.name ?? 'محمد أحمد عبد الله', phone: o.phone ?? `+9745550${String(1000 + n)}`,
      ...(o.expiry ? { passport_expiry: o.expiry } : {}) }),
    coupon: o.coupon,
  }), o.at ?? NOW)
  if (!r.ok) throw new Error(`booking ${JSON.stringify(r)}`)
  return r
}
const upload = (b: Awaited<ReturnType<typeof book>>, kind: 'passport' | 'photo' = 'passport') =>
  saveDocument(db, bucket, { bookingId: b.bookingId, accessCode: b.accessCode, pilgrimId: b.pilgrims[0].id, kind, bytes: JPEG }, NOW)

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, role: 'admin' }
  clerk = { id: await staff('سارة', 'booking'), role: 'booking' }
  clerk2 = { id: await staff('علي', 'booking'), role: 'booking' }
  sup = { id: await staff('مشرف', 'supervisor'), role: 'supervisor' }
})

describe('tasks', () => {
  test('appear from live data and vanish when the work is done', async () => {
    const b = await book()
    const doc = await upload(b)
    if (!doc.ok) throw new Error('doc')
    const late = await book({ at: new Date(NOW.getTime() - 30 * 3600_000), expiry: '2027-03-01', name: 'خالد' })

    const tasks = await listTasks(db, admin, NOW)
    const keys = tasks.map((t) => t.key)
    expect(keys).toContain(`doc:${doc.id}`)
    expect(keys).toContain(`hold:${late.bookingId}`)
    expect(keys).toContain(`passport:${late.pilgrims[0].id}`)
    expect(keys).not.toContain(`hold:${b.bookingId}`) // its deadline is still far
    const hold = tasks.find((t) => t.kind === 'hold')!
    expect(hold).toMatchObject({ bookingId: late.bookingId, detail: 'خالد', phone: expect.stringContaining('+974'), assignee: null })
    expect(tasks.find((t) => t.kind === 'doc')).toMatchObject({ href: `/admin/bookings/${b.bookingId}?tab=docs`, title: expect.stringContaining('صورة الجواز') })

    await reviewDocument(db, doc.id, 'accepted', admin.id)
    await recordPayment(db, late.bookingId, 100, 'cash', admin.id, NOW)
    const after = (await listTasks(db, admin, NOW)).map((t) => t.key)
    expect(after).not.toContain(`doc:${doc.id}`)
    expect(after).not.toContain(`hold:${late.bookingId}`)
    expect(after).toContain(`passport:${late.pilgrims[0].id}`)
    expect(await cancelBooking(db, late.bookingId, admin.id, 'طلب العميل')).toEqual({ ok: true }) // a deposit keeps it open
    expect((await listTasks(db, admin, NOW)).some((t) => t.key === `passport:${late.pilgrims[0].id}`)).toBe(false)
  })

  test('a consented new quote is a task until published', async () => {
    const b = await book()
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, b.bookingId)
    const BACK = new Date('2026-12-30T08:00:00Z')
    expect(await saveQuote(db, b.bookingId, { rating: 5, text: 'رحلة مباركة', consent: true }, BACK)).toEqual({ ok: true })
    const quote = (await listTasks(db, clerk, BACK)).find((t) => t.kind === 'quote')!
    expect(quote).toMatchObject({ href: '/admin/quotes', detail: 'محمد · ★5' })
    await db.run(`UPDATE pilgrim_quotes SET status = 'published'`)
    expect((await listTasks(db, clerk, BACK)).some((t) => t.kind === 'quote')).toBe(false)
  })

  test('supervisors get no office tasks', async () => {
    await upload(await book())
    expect(await listTasks(db, sup, NOW)).toEqual([])
    expect(await inboxCounts(db, sup, NOW)).toEqual({ tasks: 0, mine: 0, unread: 0, byKind: { lost: 0, doc: 0, hold: 0, quote: 0, passport: 0, receipt: 0 } })
  })
})

describe('delegation', () => {
  test('assign, reassign and unassign, each logged; mine sort first', async () => {
    const b1 = await book()
    const d1 = await upload(b1)
    const b2 = await book()
    const d2 = await upload(b2)
    if (!d1.ok || !d2.ok) throw new Error('docs')
    const key = `doc:${d2.id}`

    expect(await assignTask(db, key, clerk.id, admin, ' راجعها اليوم ', NOW)).toEqual({ ok: true })
    let mine = await listTasks(db, clerk, NOW)
    expect(mine[0]).toMatchObject({ key, assignee: { id: clerk.id, name: 'سارة' }, note: 'راجعها اليوم' })
    expect((await listTasks(db, admin, NOW)).find((t) => t.key === key)?.assignee?.name).toBe('سارة')
    expect(await inboxCounts(db, clerk, NOW)).toMatchObject({ mine: 1, byKind: { doc: 2 } })

    expect(await assignTask(db, key, clerk2.id, clerk, '', NOW)).toEqual({ ok: true })
    mine = await listTasks(db, clerk2, NOW)
    expect(mine[0]).toMatchObject({ key, assignee: { id: clerk2.id }, note: null })
    expect(await db.all('SELECT * FROM task_assignments')).toHaveLength(1)

    expect(await assignTask(db, key, null, admin, '', NOW)).toEqual({ ok: true })
    expect(await db.all('SELECT * FROM task_assignments')).toHaveLength(0)

    const log = await db.all<{ action: string; staff_id: string; entity: string; entity_id: string; detail: string }>(
      `SELECT action, staff_id, entity, entity_id, detail FROM audit_log WHERE action LIKE 'task.%' ORDER BY rowid`)
    expect(log.map((l) => [l.action, l.staff_id])).toEqual([['task.assigned', admin.id], ['task.assigned', clerk.id], ['task.unassigned', admin.id]])
    expect(log.every((l) => l.entity === 'task' && l.entity_id === key)).toBe(true)
    expect(JSON.parse(log[1].detail)).toMatchObject({ to: clerk2.id, from: clerk.id })
  })

  test('refuses a bad key, a vanished task, a supervisor, an inactive or wrong-role assignee', async () => {
    const d = await upload(await book())
    if (!d.ok) throw new Error('doc')
    const key = `doc:${d.id}`
    expect(await assignTask(db, 'nonsense', clerk.id, admin, '', NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await assignTask(db, 'doc:', clerk.id, admin, '', NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await assignTask(db, `doc:${crypto.randomUUID()}`, clerk.id, admin, '', NOW)).toEqual({ ok: false, error: 'not_found' })
    expect(await assignTask(db, key, clerk.id, sup, '', NOW)).toEqual({ ok: false, error: 'forbidden' })
    expect(await assignTask(db, key, sup.id, admin, '', NOW)).toEqual({ ok: false, error: 'bad_assignee' })
    expect(await assignTask(db, key, 'nobody', admin, '', NOW)).toEqual({ ok: false, error: 'bad_assignee' })
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', clerk2.id)
    expect(await assignTask(db, key, clerk2.id, admin, '', NOW)).toEqual({ ok: false, error: 'bad_assignee' })
    expect(await db.all('SELECT * FROM task_assignments')).toHaveLength(0)
  })

  test('pruneAssignments removes hand-overs whose task is gone', async () => {
    const d1 = await upload(await book())
    const d2 = await upload(await book())
    if (!d1.ok || !d2.ok) throw new Error('docs')
    await assignTask(db, `doc:${d1.id}`, clerk.id, admin, '', NOW)
    await assignTask(db, `doc:${d2.id}`, clerk.id, admin, '', NOW)
    await reviewDocument(db, d1.id, 'accepted', admin.id)
    expect((await listTasks(db, clerk, NOW)).filter((t) => t.assignee)).toHaveLength(1) // stale row ignored
    expect(await pruneAssignments(db, NOW)).toBe(1)
    expect(await db.all<{ task_key: string }>('SELECT task_key FROM task_assignments')).toEqual([{ task_key: `doc:${d2.id}` }])
    expect(await pruneAssignments(db, NOW)).toBe(0)
  })
})

describe('notices', () => {
  test('booking staff never see payment.recorded; supervisors see nothing', async () => {
    const b = await book()
    await recordPayment(db, b.bookingId, 100, 'cash', admin.id, NOW)
    expect(KIND_ROLES['payment.recorded']).toEqual(['admin'])
    expect(canSeeKind('booking', 'payment.recorded')).toBe(false)
    expect(canSeeKind('supervisor', 'booking.created')).toBe(false)
    const forAdmin = await listFyi(db, admin, { read: false, now: NOW })
    const forClerk = await listFyi(db, clerk, { read: false, now: NOW })
    expect(forAdmin.map((i) => i.kind).sort()).toEqual(['booking.created', 'payment.recorded'])
    expect(forClerk.map((i) => i.kind)).toEqual(['booking.created'])
    expect(await listFyi(db, sup, { read: false, now: NOW })).toEqual([])
    expect((await inboxCounts(db, clerk, NOW)).unread).toBe(1)
    expect((await inboxCounts(db, admin, NOW)).unread).toBe(2)
  })

  test('reads are per staff member; markAllRead only ticks what the role sees', async () => {
    const b = await book()
    await recordPayment(db, b.bookingId, 100, 'cash', admin.id, NOW)
    const [created] = await listFyi(db, clerk, { read: false, now: NOW })
    await markRead(db, clerk.id, [created.id, created.id, 'missing'], NOW)
    expect(await listFyi(db, clerk, { read: false, now: NOW })).toEqual([])
    expect(await listFyi(db, clerk, { read: true, now: NOW })).toEqual([expect.objectContaining({ id: created.id, read: true })])
    expect(await listFyi(db, clerk2, { read: false, now: NOW })).toHaveLength(1) // a colleague still sees it new

    await markAllRead(db, clerk2, LATER)
    expect(await db.all('SELECT * FROM notification_reads WHERE staff_id = ?', clerk2.id)).toHaveLength(1) // not the payment
    await markAllRead(db, admin, LATER)
    expect((await inboxCounts(db, admin, LATER)).unread).toBe(0)
    expect(await listFyi(db, admin, { read: true, now: LATER })).toHaveLength(2)
    expect(await listFyi(db, admin, { read: true, now: new Date(LATER.getTime() + 15 * 86_400_000) })).toEqual([]) // done keeps 14 days
  })

  test('groupFyi joins neighbours of the same kind on the same Qatar day', () => {
    const item = (id: string, kind: FyiItem['kind'], created_at: string): FyiItem => ({ id, kind, booking_id: 'b', number: 'SH', text: id, created_at, read: false })
    const groups = groupFyi([
      item('1', 'booking.created', '2026-12-05T20:30:00Z'), // 23:30 Qatar, 5 Dec
      item('2', 'booking.created', '2026-12-05T10:00:00Z'),
      item('3', 'booking.created', '2026-12-04T21:30:00Z'), // 00:30 Qatar, 5 Dec
      item('4', 'booking.created', '2026-12-04T20:30:00Z'), // 23:30 Qatar, 4 Dec
      item('5', 'document.uploaded', '2026-12-04T20:00:00Z'),
      item('6', 'booking.created', '2026-12-04T19:00:00Z'),
    ])
    expect(groups.map((g) => [g.kind, g.day, g.items.map((i) => i.id).join('')])).toEqual([
      ['booking.created', '2026-12-05', '123'],
      ['booking.created', '2026-12-04', '4'],
      ['document.uploaded', '2026-12-04', '5'],
      ['booking.created', '2026-12-04', '6'],
    ])
    expect(groupFyi([])).toEqual([])
  })
})

describe('preferences', () => {
  test('defaults, merge over defaults, bad JSON falls back', async () => {
    expect(await getPrefs(db, clerk.id)).toEqual(DEFAULT_PREFS)
    await db.run(`UPDATE staff SET notify_prefs = ? WHERE id = ?`, JSON.stringify({ push: { money: false, docs: 'no' }, digest: false }), clerk.id)
    expect(await getPrefs(db, clerk.id)).toEqual({ push: { ...DEFAULT_PREFS.push, money: false }, digest: false })
    await db.run(`UPDATE staff SET notify_prefs = '{not json' WHERE id = ?`, clerk.id)
    expect(await getPrefs(db, clerk.id)).toEqual(DEFAULT_PREFS)
    await savePrefs(db, clerk.id, { push: { ...DEFAULT_PREFS.push, assigned: false }, digest: true })
    expect((await getPrefs(db, clerk.id)).push.assigned).toBe(false)
    expect(DEFAULT_PREFS.push.assigned).toBe(true) // defaults not mutated
  })

  test('each notice kind maps to a push preference', () => {
    expect(prefKeyFor('booking.created')).toBe('new_booking')
    expect(prefKeyFor('referral.booked')).toBe('new_booking')
    expect(prefKeyFor('quote.submitted')).toBe('new_booking')
    expect(prefKeyFor('document.uploaded')).toBe('docs')
    expect(prefKeyFor('document.reuploaded')).toBe('docs')
    expect(prefKeyFor('booking.cancelled')).toBe('cancelled')
    expect(prefKeyFor('booking.expired')).toBe('cancelled')
    expect(prefKeyFor('payment.recorded')).toBe('money')
  })
})

describe('new notice kinds are written', () => {
  const kinds = async () => (await listNotifications(db)).map((x) => x.kind)

  test('booking.cancelled, once, only when the cancel happens', async () => {
    const b = await book({ name: 'خالد' })
    const c = await book()
    await cancelBooking(db, b.bookingId, admin.id, 'طلب العميل')
    await cancelBooking(db, b.bookingId, admin.id, 'مرة ثانية') // already cancelled
    expect((await listNotifications(db)).filter((x) => x.kind === 'booking.cancelled').map((x) => x.text)).toEqual(['حجز ملغى: خالد · طلب العميل'])
    await cancelMany(db, [c.bookingId], admin.id, 'جماعي')
    expect((await kinds()).filter((k) => k === 'booking.cancelled')).toHaveLength(2)
  })

  test('payment.recorded with the amount, from recordPayment and markPaid', async () => {
    const b = await book({ name: 'خالد' })
    await recordPayment(db, b.bookingId, 1000, 'cash', admin.id, NOW)
    expect((await listNotifications(db)).find((x) => x.kind === 'payment.recorded')?.text).toBe('دفعة 1,000 ر.ق · خالد')
    await markPaid(db, b.bookingId, admin.id, NOW)
    expect((await kinds()).filter((k) => k === 'payment.recorded')).toHaveLength(2)
    await recordPayment(db, b.bookingId, 5, 'cash', admin.id, NOW) // nothing owed: refused, no notice
    expect((await kinds()).filter((k) => k === 'payment.recorded')).toHaveLength(2)
  })

  test('document.reuploaded after the office marked it unclear', async () => {
    const b = await book()
    const first = await upload(b)
    if (!first.ok) throw new Error('doc')
    await reviewDocument(db, first.id, 'unclear', admin.id, 'الصورة غير واضحة')
    await upload(b)
    const list = await listNotifications(db)
    expect(list.filter((x) => x.kind === 'document.uploaded')).toHaveLength(1)
    expect(list.find((x) => x.kind === 'document.reuploaded')?.text).toBe('أعاد رفع صورة الجواز · محمد أحمد عبد الله')
  })

  test('quote.submitted on the first save only', async () => {
    const b = await book()
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, b.bookingId)
    const BACK = new Date('2026-12-30T08:00:00Z')
    await saveQuote(db, b.bookingId, { rating: 5, text: 'رحلة مباركة', consent: true }, BACK)
    await saveQuote(db, b.bookingId, { rating: 4, text: 'رحلة مباركة جدًا', consent: true }, BACK)
    const quotes = (await listNotifications(db)).filter((x) => x.kind === 'quote.submitted')
    expect(quotes.map((x) => x.text)).toEqual(['انطباع جديد · محمد أحمد عبد الله · ★5'])
  })

  test('referral.booked when a referral code lands; not for a plain booking', async () => {
    const code = await ensureReferralCode(db, { key: '55599999', nameAr: 'سالم علي', nameEn: 'Salem Ali' })
    await book()
    expect(await kinds()).not.toContain('referral.booked')
    const r = await book({ coupon: code.code, phone: '+97433112233' })
    expect(r.coupon).toBe('applied')
    expect((await listNotifications(db)).find((x) => x.kind === 'referral.booked')?.text).toBe('حجز بدعوة من سالم')
  })
})
