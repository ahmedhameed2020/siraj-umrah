import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment, setBookingAmount } from '@/lib/admin'
import {
  CLAIM_WORDS, MAX_CLAIM_BYTES, acceptClaim, claimsForBooking, createClaim, listOpenClaims, loadClaimFile, openClaimFor,
  pushClaim, rejectClaim, sniffClaimType,
} from '@/lib/claims'
import { createDb, type Db } from '@/lib/db'
import type { BucketLike } from '@/lib/env'
import { DEFAULT_PREFS, assignTask, inboxCounts, listTasks, savePrefs } from '@/lib/inbox'
import type { PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { addStaff, createFirstAdmin } from '@/lib/staff'
import { saveStaffSubscription } from '@/lib/staffPush'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-10T08:00:00Z')
const LATER = new Date('2026-12-10T09:00:00Z')
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)])
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
const HEIC = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0])

function memoryBucket() {
  const objects = new Map<string, { bytes: ArrayBuffer; type?: string }>()
  const bucket: BucketLike = {
    put: async (key, value, options) => { objects.set(key, { bytes: value, type: options?.httpMetadata?.contentType }) },
    get: async (key) => { const o = objects.get(key); return o ? { body: new Response(o.bytes).body!, httpMetadata: { contentType: o.type } } : null },
    delete: async (key) => { objects.delete(key) },
  }
  return { bucket, objects }
}

async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}

let db: Db
let bucket: BucketLike
let objects: Map<string, { bytes: ArrayBuffer; type?: string }>
let admin: { id: string; role: 'admin' }
let clerk: { id: string; role: 'booking' }
let bookingId: string
let total: number
let n = 0

const status = async (id = bookingId) => (await db.first<{ status: string }>('SELECT status FROM bookings WHERE id = ?', id))!.status
const claim = (bytes = JPEG, amount: number | null = 1500, note = 'تحويل فورًا', now = NOW) =>
  createClaim(db, bucket, bookingId, bytes, 'image/jpeg', amount, note, now)

beforeEach(async () => {
  db = createDb(await migratedD1())
  ;({ bucket, objects } = memoryBucket())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, role: 'admin' }
  const c = await addStaff(db, { name: 'سارة', email: `desk-${++n}@example.com`, role: 'booking', password: 'a-long-passphrase' }, admin.id)
  if (!c.ok) throw new Error('staff')
  clerk = { id: c.id, role: 'booking' }
  const r = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n) }) }), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  if ((await db.first<{ amount: number | null }>('SELECT amount FROM bookings WHERE id = ?', bookingId))!.amount == null) {
    await setBookingAmount(db, bookingId, 3000, admin.id, 'سعر')
  }
  total = (await db.first<{ amount: number }>('SELECT amount FROM bookings WHERE id = ?', bookingId))!.amount
})

describe('sniffClaimType', () => {
  test('knows photos, iPhone HEIC and PDF by their bytes, nothing else', () => {
    expect(sniffClaimType(JPEG)).toBe('image/jpeg')
    expect(sniffClaimType(PDF)).toBe('application/pdf')
    expect(sniffClaimType(HEIC)).toBe('image/heic')
    expect(sniffClaimType(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31]))).toBe('image/heif')
    expect(sniffClaimType(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]))).toBeNull() // mp4
    expect(sniffClaimType(new TextEncoder().encode('<html>'))).toBeNull()
  })
})

describe('createClaim', () => {
  test('stores the file under claims/<booking>/<id>, moves a waiting booking to review, and logs it', async () => {
    const r = await claim()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect([...objects.keys()]).toEqual([`claims/${bookingId}/${r.id}`])
    expect(objects.get(`claims/${bookingId}/${r.id}`)!.type).toBe('image/jpeg')
    expect(await status()).toBe('review')
    const row = await db.first('SELECT amount, note, status, content_type FROM payment_claims WHERE id = ?', r.id)
    expect(row).toEqual({ amount: 1500, note: 'تحويل فورًا', status: 'new', content_type: 'image/jpeg' })
    expect(await db.first(`SELECT staff_id, entity FROM audit_log WHERE action = 'claim.submitted' AND entity_id = ?`, r.id)).toEqual({ staff_id: null, entity: 'payment_claim' })
    expect(await openClaimFor(db, bookingId)).toMatchObject({ id: r.id, amount: 1500 })
  })

  test('the browser\'s type is not trusted; bad, empty, oversize files and bad fields are refused', async () => {
    expect(await createClaim(db, bucket, bookingId, new TextEncoder().encode('<svg/>'), 'image/png', null, '', NOW)).toEqual({ ok: false, error: 'bad_file' })
    expect(await claim(new Uint8Array())).toEqual({ ok: false, error: 'bad_file' })
    const big = new Uint8Array(MAX_CLAIM_BYTES + 1); big.set(JPEG)
    expect(await claim(big)).toEqual({ ok: false, error: 'too_large' })
    expect(await claim(JPEG, -5)).toEqual({ ok: false, error: 'invalid' })
    expect(await claim(JPEG, 12.5)).toEqual({ ok: false, error: 'invalid' })
    expect(await claim(JPEG, null, 'x'.repeat(301))).toEqual({ ok: false, error: 'invalid' })
    expect(await createClaim(db, bucket, 'nope', JPEG, 'image/jpeg', null, '', NOW)).toEqual({ ok: false, error: 'not_found' })
    expect(objects.size).toBe(0)
    expect(await status()).toBe('pending')
  })

  test('PDF and HEIC are kept with their real type; amount and note are optional', async () => {
    const p = await claim(PDF, null, '')
    const h = await claim(HEIC, null, '  ', LATER)
    if (!p.ok || !h.ok) throw new Error('claim')
    expect(await db.first('SELECT content_type, amount, note FROM payment_claims WHERE id = ?', p.id)).toEqual({ content_type: 'application/pdf', amount: null, note: null })
    expect((await db.first<{ content_type: string }>('SELECT content_type FROM payment_claims WHERE id = ?', h.id))!.content_type).toBe('image/heic')
  })

  test('a newer receipt replaces the one still waiting, so one is open at a time', async () => {
    const first = await claim(JPEG, 1000, 'الأول', NOW)
    const second = await claim(PDF, 1500, 'الثاني', LATER)
    if (!first.ok || !second.ok) throw new Error('claim')
    const list = await claimsForBooking(db, bookingId)
    expect(list.map((c) => [c.id, c.status])).toEqual([[second.id, 'new'], [first.id, 'rejected']])
    expect(list[1].decision_note).toBe(CLAIM_WORDS.replaced)
    expect(list[1].note).toBe('الأول')
    expect((await listOpenClaims(db)).map((c) => c.id)).toEqual([second.id])
  })

  test('a paid booking keeps its status; a closed one takes no receipt', async () => {
    await recordPayment(db, bookingId, total, 'fawran', admin.id, NOW)
    expect(await status()).toBe('paid')
    expect((await claim()).ok).toBe(true)
    expect(await status()).toBe('paid')

    const other = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n) }) }), NOW)
    if (!other.ok) throw new Error('booking')
    await cancelBooking(db, other.bookingId, admin.id, 'طلب المعتمر')
    expect(await createClaim(db, bucket, other.bookingId, JPEG, 'image/jpeg', null, '', NOW)).toEqual({ ok: false, error: 'closed' })
  })
})

describe('deciding', () => {
  test('accepting records no money; the booking stays in review until a payment stands against it', async () => {
    const r = await claim()
    if (!r.ok) throw new Error('claim')
    expect(await acceptClaim(db, r.id, admin.id, LATER)).toEqual({ ok: true, bookingId })
    expect(await db.first(`SELECT COUNT(*) AS n FROM payments WHERE booking_id = ?`, bookingId)).toEqual({ n: 0 })
    expect(await status()).toBe('review')
    const [c] = await claimsForBooking(db, bookingId)
    expect(c).toMatchObject({ status: 'accepted', decided_by: admin.id, decided_name: 'المدير', decided_at: LATER.toISOString() })
    expect(await acceptClaim(db, r.id, admin.id)).toEqual({ ok: false, error: 'decided' })
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'claim.accepted' AND staff_id = ?`, admin.id)).toEqual({ n: 1 })
  })

  test('accepting after a part payment puts the booking back to waiting for the rest; a full payment makes it paid', async () => {
    const r = await claim()
    if (!r.ok) throw new Error('claim')
    expect((await recordPayment(db, bookingId, 1000, 'fawran', admin.id, NOW)).ok).toBe(true)
    expect(await status()).toBe('review')
    await acceptClaim(db, r.id, admin.id)
    expect(await status()).toBe('pending')

    const again = await claim(JPEG, total - 1000, '', LATER)
    if (!again.ok) throw new Error('claim')
    expect((await recordPayment(db, bookingId, total - 1000, 'fawran', admin.id, LATER)).ok).toBe(true)
    expect(await status()).toBe('paid')
    await acceptClaim(db, again.id, admin.id)
    expect(await status()).toBe('paid')
  })

  test('rejecting needs a reason and sends the booking back to waiting for payment', async () => {
    const r = await claim()
    if (!r.ok) throw new Error('claim')
    expect(await rejectClaim(db, r.id, admin.id, '  ')).toEqual({ ok: false, error: 'invalid' })
    expect(await rejectClaim(db, 'nope', admin.id, 'سبب')).toEqual({ ok: false, error: 'not_found' })
    expect(await rejectClaim(db, r.id, admin.id, 'المبلغ لم يصل')).toEqual({ ok: true, bookingId })
    expect(await status()).toBe('pending')
    const [c] = await claimsForBooking(db, bookingId)
    expect(c).toMatchObject({ status: 'rejected', decision_note: 'المبلغ لم يصل', note: 'تحويل فورًا' })
    expect(await openClaimFor(db, bookingId)).toBeNull()
    expect(await rejectClaim(db, r.id, admin.id, 'مرة أخرى')).toEqual({ ok: false, error: 'decided' })
  })

  test('loadClaimFile serves the stored bytes with their type', async () => {
    const r = await claim(PDF)
    if (!r.ok) throw new Error('claim')
    const file = await loadClaimFile(db, bucket, r.id)
    expect(file?.contentType).toBe('application/pdf')
    expect(new Uint8Array(await new Response(file!.body).arrayBuffer())).toEqual(PDF)
    expect(await loadClaimFile(db, bucket, 'nope')).toBeNull()
  })
})

describe('inbox', () => {
  test('a waiting receipt is an admin-only task that leads to the pay tab and goes when decided', async () => {
    const r = await claim()
    if (!r.ok) throw new Error('claim')
    const tasks = await listTasks(db, admin, NOW)
    const t = tasks.find((x) => x.kind === 'receipt')
    expect(t).toMatchObject({ key: `receipt:${r.id}`, bookingId, href: `/admin/bookings/${bookingId}?tab=pay` })
    expect(t!.title.startsWith('إيصال تحويل')).toBe(true)
    expect((await inboxCounts(db, admin, NOW)).byKind.receipt).toBe(1)
    expect((await listTasks(db, clerk, NOW)).some((x) => x.kind === 'receipt')).toBe(false)
    // The hold task does not double it: the booking is in review now.
    expect(tasks.some((x) => x.kind === 'hold' && x.bookingId === bookingId)).toBe(false)
    expect(await assignTask(db, `receipt:${r.id}`, admin.id, admin, '', NOW)).toEqual({ ok: true })
    expect(await assignTask(db, `receipt:${r.id}`, clerk.id, admin, '', NOW)).toEqual({ ok: false, error: 'bad_assignee' })
    expect(await assignTask(db, `receipt:${r.id}`, null, clerk, '', NOW)).toEqual({ ok: false, error: 'forbidden' })
    await rejectClaim(db, r.id, admin.id, 'غير واضح')
    expect((await listTasks(db, admin, NOW)).some((x) => x.kind === 'receipt')).toBe(false)
  })
})

describe('pushClaim', () => {
  test('reaches admin phones only, with its own title, and respects the money switch', async () => {
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/admin'), admin.id, NOW)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/desk'), clerk.id, NOW)
    const r = await claim()
    if (!r.ok) throw new Error('claim')
    const urls: string[] = []
    const fetcher = async (url: string) => { urls.push(url); return new Response(null, { status: 201 }) }
    expect(await pushClaim(db, r.id, fetcher)).toEqual({ sent: 1, failed: 0, gone: 0 })
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/admin'])
    expect(CLAIM_WORDS.pushTitle).toBe('إيصال تحويل')

    await savePrefs(db, admin.id, { ...DEFAULT_PREFS, push: { ...DEFAULT_PREFS.push, money: false } })
    expect(await pushClaim(db, r.id, fetcher)).toEqual({ sent: 0, failed: 0, gone: 0 })
    expect(await pushClaim(db, 'nope', fetcher)).toEqual({ sent: 0, failed: 0, gone: 0 })
  })
})
