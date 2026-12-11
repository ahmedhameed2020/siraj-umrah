import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { saveDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { rateLimit } from '@/lib/guard'
import { pilgrimLogin } from '@/lib/portal'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, staffLogin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

// Guesses sent at the same moment must each count: the lock may not be outrun by a burst.
const NOW = new Date('2026-12-01T10:00:00Z')
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
let db: Db
beforeEach(async () => { db = createDb(await migratedD1()) })

const burst = <T>(n: number, run: () => Promise<T>) => Promise.all(Array.from({ length: n }, run))

describe('staff login', () => {
  test('ten wrong passwords at once lock the account, so the right one is refused after', async () => {
    await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
    const answers = await burst(10, () => staffLogin(db, 'owner@example.com', 'wrong', NOW))
    expect(answers.every((a) => !a.ok)).toBe(true)
    expect(await staffLogin(db, 'owner@example.com', 'a-long-passphrase', NOW)).toEqual({ ok: false, error: 'locked' })
    // Once the lock has passed, the right password works and clears the count.
    const later = new Date(NOW.getTime() + 16 * 60_000)
    expect(await staffLogin(db, 'owner@example.com', 'a-long-passphrase', later)).toMatchObject({ ok: true })
    expect(await db.first('SELECT failed_logins, locked_until FROM staff')).toEqual({ failed_logins: 0, locked_until: null })
  })
})

describe('document upload by access code', () => {
  test('ten wrong codes at once lock the booking, so the right code is refused after', async () => {
    const b = await createBooking(db, registration({ lead: person({ passport_no: passportNo(1) }) }), NOW)
    if (!b.ok) throw new Error('booking')
    const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} } as unknown as BucketLike
    const input = (accessCode: string) => ({ bookingId: b.bookingId, accessCode, pilgrimId: b.pilgrims[0].id, kind: 'passport' as const, bytes: JPEG })
    const wrong = b.accessCode === '000000' ? '111111' : '000000'
    const answers = await burst(10, () => saveDocument(db, bucket, input(wrong), NOW))
    expect(answers.every((a) => !a.ok)).toBe(true)
    expect(await saveDocument(db, bucket, input(b.accessCode), NOW)).toEqual({ ok: false, error: 'locked' })
  })
})

describe('pilgrim login', () => {
  test('ten wrong phones at once lock the booking', async () => {
    const b = await createBooking(db, registration({ lead: person({ passport_no: passportNo(2), qid: '28481800111' }) }), NOW)
    if (!b.ok) throw new Error('booking')
    await burst(10, () => pilgrimLogin(db, '28481800111', '+97433000000', NOW))
    expect(await pilgrimLogin(db, '28481800111', '+97455500147', NOW)).toEqual({ ok: false, error: 'locked' })
  })

  test('a newer unconfirmed booking made with the same ID and phone does not take the sign-in from the confirmed one', async () => {
    const real = await createBooking(db, registration({ lead: person({ passport_no: passportNo(3), qid: '28481800222' }) }), NOW)
    if (!real.ok) throw new Error('booking')
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, real.bookingId)
    const later = new Date(NOW.getTime() + 60_000)
    const other = await createBooking(db, registration({ lead: person({ passport_no: passportNo(4), qid: '28481800222' }) }), later)
    if (!other.ok) throw new Error('booking')
    expect(await pilgrimLogin(db, '28481800222', '+97455500147', later)).toEqual({ ok: true, bookingId: real.bookingId })
  })
})

describe('rateLimit', () => {
  test('a burst of attempts at once gets no more through than the limit', async () => {
    const limits = [{ minutes: 15, max: 3 }]
    const answers = await burst(10, () => rateLimit(db, 'test', '1.2.3.4', 'key', NOW, limits))
    expect(answers.filter((a) => a.ok)).toHaveLength(3)
    expect(await db.first('SELECT COUNT(*) AS n FROM rate_hits')).toEqual({ n: 3 })
    // Looking without recording says no once the limit is used up.
    expect((await rateLimit(db, 'test', '1.2.3.4', 'key', NOW, limits, false)).ok).toBe(false)
  })
})
