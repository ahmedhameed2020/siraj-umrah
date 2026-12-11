import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { FIRM_DAYS, deviceStatus, markAppSeen, setupDue } from '@/lib/device'
import { saveSubscription, type PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

// The seeded trip runs 18–28 December 2026.
const BOOKED = new Date('2026-12-05T08:00:00Z')
let db: Db
let bookingId: string

async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}

beforeEach(async () => {
  db = createDb(await migratedD1())
  const r = await createBooking(db, registration(), BOOKED)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
})

describe('setup gate timing (ADR-012)', () => {
  test('soft well before the trip, firm from three days before departure through the return day, then nothing', async () => {
    expect(FIRM_DAYS).toBe(3)
    expect(await setupDue(db, bookingId, new Date('2026-12-14T08:00:00Z'))).toBe('soft')
    expect(await setupDue(db, bookingId, new Date('2026-12-14T21:30:00Z'))).toBe('firm') // 00:30 on the 15th in Qatar
    expect(await setupDue(db, bookingId, new Date('2026-12-20T08:00:00Z'))).toBe('firm')
    expect(await setupDue(db, bookingId, new Date('2026-12-28T18:00:00Z'))).toBe('firm')
    expect(await setupDue(db, bookingId, new Date('2026-12-29T08:00:00Z'))).toBeNull()
  })

  test('not asked of cancelled or visa-only bookings', async () => {
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId)
    expect(await setupDue(db, bookingId, BOOKED)).toBeNull()
    await db.run("UPDATE bookings SET status = 'pending', service = 'visa_only' WHERE id = ?", bookingId)
    expect(await setupDue(db, bookingId, BOOKED)).toBeNull()
  })
})

describe('device status for staff', () => {
  test('nothing set up at first; the app shows once opened installed, reminders once subscribed', async () => {
    expect((await deviceStatus(db, [bookingId])).get(bookingId)).toEqual({ app: false, push: false, seenAt: null })
    expect(await markAppSeen(db, bookingId, BOOKED)).toBe(true)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/1'), bookingId, BOOKED)
    const s = (await deviceStatus(db, [bookingId, 'missing'])).get(bookingId)!
    expect(s).toEqual({ app: true, push: true, seenAt: BOOKED.toISOString() })
    expect((await deviceStatus(db, ['missing'])).get('missing')).toEqual({ app: false, push: false, seenAt: null })
  })

  test('the app-opened time is written at most once an hour', async () => {
    expect(await markAppSeen(db, bookingId, BOOKED)).toBe(true)
    expect(await markAppSeen(db, bookingId, new Date(BOOKED.getTime() + 30 * 60_000))).toBe(false)
    expect(await markAppSeen(db, bookingId, new Date(BOOKED.getTime() + 61 * 60_000))).toBe(true)
  })
})
