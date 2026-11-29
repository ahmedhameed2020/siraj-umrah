import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment, resetAccessCode, updatePilgrim } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { savePilgrimDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { getPortal, pilgrimLogin } from '@/lib/portal'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const TODAY = '2026-12-01'
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1])
let db: Db
let staffId: string
let booking: Extract<Awaited<ReturnType<typeof createBooking>>, { ok: true }>

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سعيد', resident: false, qid: undefined, passport_no: 'B7654321', relation: 'أب' })] }), NOW)
  if (!r.ok) throw new Error(r.error)
  booking = r
})

describe('pilgrimLogin', () => {
  test('the Qatari ID with the access code opens the booking', async () => {
    expect(await pilgrimLogin(db, '28481800123', booking.accessCode, NOW)).toEqual({ ok: true, bookingId: booking.bookingId })
  })
  test('a passport number works too, for the lead or a companion, however it is typed', async () => {
    expect(await pilgrimLogin(db, ' a1234-5678 ', booking.accessCode, NOW)).toMatchObject({ ok: true })
    expect(await pilgrimLogin(db, 'b٧٦٥٤٣٢١', `${booking.accessCode.slice(0, 3)} ${booking.accessCode.slice(3)}`, NOW)).toMatchObject({ ok: true })
  })
  test('a wrong code and an unknown number get the same answer', async () => {
    expect(await pilgrimLogin(db, '28481800123', '000000', NOW)).toEqual({ ok: false, error: 'wrong' })
    expect(await pilgrimLogin(db, '29999999999', booking.accessCode, NOW)).toEqual({ ok: false, error: 'wrong' })
  })
  test('five wrong codes lock the booking for fifteen minutes', async () => {
    for (let i = 0; i < 5; i++) await pilgrimLogin(db, '28481800123', '000000', NOW)
    expect(await pilgrimLogin(db, '28481800123', booking.accessCode, NOW)).toEqual({ ok: false, error: 'locked' })
    expect(await pilgrimLogin(db, '28481800123', booking.accessCode, new Date(NOW.getTime() + 16 * 60_000))).toMatchObject({ ok: true })
  })
  test('with two bookings under one ID, each code opens its own', async () => {
    await cancelBooking(db, booking.bookingId, staffId, 'تجربة')
    const again = await createBooking(db, registration(), NOW)
    if (!again.ok) throw new Error(again.error)
    expect(await pilgrimLogin(db, '28481800123', again.accessCode, NOW)).toEqual({ ok: true, bookingId: again.bookingId })
    expect(await pilgrimLogin(db, '28481800123', booking.accessCode, NOW)).toEqual({ ok: true, bookingId: booking.bookingId })
  })
})

describe('getPortal', () => {
  test('shows the trip, the money and what each person still has to upload', async () => {
    await recordPayment(db, booking.bookingId, 500, 'cash', staffId, NOW)
    await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: JPEG })
    const portal = await getPortal(db, booking.bookingId)
    expect(portal).toMatchObject({ number: 'SH-1218-001', status: 'pending', amount: 2050, paid: 500, remaining: 1550, trip: { depart_date: '2026-12-18' } })
    expect(portal!.pilgrims.map((p) => [p.name_ar, p.resident, Object.keys(p.documents).sort()])).toEqual([
      ['محمد أحمد عبد الله', true, ['passport', 'photo', 'residence']],
      ['سعيد', false, ['passport', 'photo']],
    ])
    expect(portal!.pilgrims[0].documents.passport).toEqual({ status: 'uploaded', note: null })
    expect(portal!.pilgrims[0].documents.photo).toBeNull()
  })
  test('carries no passport numbers or other identity details', async () => {
    expect(JSON.stringify(await getPortal(db, booking.bookingId))).not.toMatch(/A12345678|28481800123|B7654321/)
  })
  test('is null for an unknown booking', async () => {
    expect(await getPortal(db, 'nope')).toBeNull()
  })
})

describe('savePilgrimDocument', () => {
  test('refuses a pilgrim who is not on the booking', async () => {
    const other = await createBooking(db, registration({ lead: person({ passport_no: passportNo(9), qid: '28481800999' }) }), NOW)
    if (!other.ok) throw new Error('other')
    expect(await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: other.pilgrims[0].id, kind: 'passport', bytes: JPEG })).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('updatePilgrim', () => {
  const edit = (overrides: Parameters<typeof person>[0], index = 0) => updatePilgrim(db, booking.pilgrims[index].id, person(overrides), staffId, TODAY)

  test('staff correct a misspelt name and a passport number, and the change is logged', async () => {
    expect(await edit({ name_en: 'mohammed ahmed abdullah', passport_no: 'a9999 8888' })).toEqual({ ok: true })
    expect(await db.first('SELECT name_en, passport_no FROM pilgrims WHERE id = ?', booking.pilgrims[0].id)).toEqual({ name_en: 'MOHAMMED AHMED ABDULLAH', passport_no: 'A99998888' })
    const log = await db.first<{ detail: string }>("SELECT detail FROM audit_log WHERE action = 'pilgrim.updated'")
    expect(JSON.parse(log!.detail).changed.sort()).toEqual(['name_en', 'passport_no'])
  })
  test('saving without changing anything writes no log', async () => {
    expect(await edit({})).toEqual({ ok: true })
    expect(await db.first("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'pilgrim.updated'")).toEqual({ n: 0 })
  })
  test('the same checks as registration apply, by role on the booking', async () => {
    const bad = await edit({ name_en: 'محمد', phone: '55' })
    expect(bad).toMatchObject({ ok: false, error: 'invalid' })
    if (!bad.ok && bad.error === 'invalid') expect(Object.keys(bad.fields).sort()).toEqual(['name_en', 'phone'])
    expect(await edit({ name_ar: 'سعيد محمود', resident: false, qid: undefined, passport_no: 'B7654321', phone: '', relation: 'أب' }, 1)).toEqual({ ok: true })
  })
  test('a passport already on this trip under someone else is refused', async () => {
    expect(await edit({ passport_no: 'B7654321' })).toEqual({ ok: false, error: 'duplicate_passport' })
  })
  test('the short-passport warning follows the new expiry date', async () => {
    await edit({ passport_expiry: '2027-02-01' })
    expect(await db.first('SELECT passport_warning FROM pilgrims WHERE id = ?', booking.pilgrims[0].id)).toEqual({ passport_warning: 1 })
  })
  test('the visitor flag follows the edit, and login by the new passport works', async () => {
    await edit({ resident: false, qid: undefined, passport_no: 'Z1112223' })
    expect(await db.first('SELECT resident, qid FROM pilgrims WHERE id = ?', booking.pilgrims[0].id)).toEqual({ resident: 0, qid: null })
    expect(await pilgrimLogin(db, 'z1112223', booking.accessCode, NOW)).toMatchObject({ ok: true })
  })
})

describe('resetAccessCode', () => {
  test('gives the booking a new code: the old one stops working, the new one opens it, and it is logged', async () => {
    for (let i = 0; i < 5; i++) await pilgrimLogin(db, '28481800123', '000000', NOW)
    const result = await resetAccessCode(db, booking.bookingId, staffId)
    if (!result.ok) throw new Error('reset')
    expect(result.accessCode).toMatch(/^\d{6}$/)
    expect(result.accessCode).not.toBe(booking.accessCode)
    expect(await pilgrimLogin(db, '28481800123', result.accessCode, NOW)).toMatchObject({ ok: true })
    expect(await pilgrimLogin(db, '28481800123', booking.accessCode, NOW)).toEqual({ ok: false, error: 'wrong' })
    const log = await db.first<{ detail: string | null }>("SELECT detail FROM audit_log WHERE action = 'booking.code_reset'")
    expect(log).toEqual({ detail: null })
  })
  test('an unknown booking is refused', async () => {
    expect(await resetAccessCode(db, 'nope', staffId)).toEqual({ ok: false, error: 'not_found' })
  })
})
