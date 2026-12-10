import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment, unlockLogin, updatePilgrim } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { savePilgrimDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { getPortal, loginPilgrimId, nextStep, pilgrimLogin } from '@/lib/portal'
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
  const PHONE = '55500147'
  test('the Qatari ID with the mobile number on the booking opens it', async () => {
    expect(await pilgrimLogin(db, '28481800123', PHONE, NOW)).toEqual({ ok: true, bookingId: booking.bookingId })
  })
  test('the number may be typed with the country code, spaces or Arabic digits', async () => {
    for (const phone of ['+974 5550 0147', '0097455500147', '974-555-00147', '٥٥٥٠٠١٤٧']) {
      expect(await pilgrimLogin(db, '28481800123', phone, NOW)).toMatchObject({ ok: true })
    }
  })
  test('a passport number works too, for the lead or a companion, with any phone on the booking', async () => {
    await db.run("UPDATE pilgrims SET phone = '+97466612345' WHERE passport_no = 'B7654321'")
    expect(await pilgrimLogin(db, ' a1234-5678 ', PHONE, NOW)).toMatchObject({ ok: true })
    expect(await pilgrimLogin(db, 'b٧٦٥٤٣٢١', '66612345', NOW)).toMatchObject({ ok: true })
    expect(await pilgrimLogin(db, 'b٧٦٥٤٣٢١', PHONE, NOW)).toMatchObject({ ok: true })
  })
  test('a wrong or short number and an unknown ID get the same answer', async () => {
    expect(await pilgrimLogin(db, '28481800123', '55500148', NOW)).toEqual({ ok: false, error: 'wrong' })
    expect(await pilgrimLogin(db, '28481800123', '0147', NOW)).toEqual({ ok: false, error: 'wrong' })
    expect(await pilgrimLogin(db, '29999999999', PHONE, NOW)).toEqual({ ok: false, error: 'wrong' })
  })
  test('five wrong numbers lock the booking for fifteen minutes', async () => {
    for (let i = 0; i < 5; i++) await pilgrimLogin(db, '28481800123', '55500000', NOW)
    expect(await pilgrimLogin(db, '28481800123', PHONE, NOW)).toEqual({ ok: false, error: 'locked' })
    expect(await pilgrimLogin(db, '28481800123', PHONE, new Date(NOW.getTime() + 16 * 60_000))).toMatchObject({ ok: true })
  })
  test('with two bookings under one ID, the newest one opens', async () => {
    await cancelBooking(db, booking.bookingId, staffId, 'تجربة')
    const again = await createBooking(db, registration(), NOW)
    if (!again.ok) throw new Error(again.error)
    expect(await pilgrimLogin(db, '28481800123', PHONE, NOW)).toEqual({ ok: true, bookingId: again.bookingId })
  })
})

describe('loginPilgrimId', () => {
  test('the traveller whose ID or passport number was typed is the one holding the phone', async () => {
    expect(await loginPilgrimId(db, booking.bookingId, '28481800123')).toBe(booking.pilgrims[0].id)
    expect(await loginPilgrimId(db, booking.bookingId, 'b٧٦٥٤٣٢١')).toBe(booking.pilgrims[1].id)
    expect(await loginPilgrimId(db, booking.bookingId, '29999999999')).toBeNull()
    expect(await loginPilgrimId(db, booking.bookingId, '')).toBeNull()
  })
})

describe('getPortal', () => {
  test('carries each person\'s visa status and whose visa it is', async () => {
    await db.run("UPDATE pilgrims SET visa_status = 'applied' WHERE id = ?", booking.pilgrims[1].id)
    const portal = await getPortal(db, booking.bookingId)
    expect(portal!.pilgrims.map((p) => [p.visa, p.visa_status])).toEqual([['campaign', 'none'], ['campaign', 'applied']])
  })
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
    expect(await pilgrimLogin(db, 'z1112223', '55500147', NOW)).toMatchObject({ ok: true })
  })
})

describe('unlockLogin', () => {
  test('lets a locked-out pilgrim straight back in, and it is logged', async () => {
    for (let i = 0; i < 5; i++) await pilgrimLogin(db, '28481800123', '55500000', NOW)
    expect(await pilgrimLogin(db, '28481800123', '55500147', NOW)).toEqual({ ok: false, error: 'locked' })
    expect(await unlockLogin(db, booking.bookingId, staffId)).toEqual({ ok: true })
    expect(await pilgrimLogin(db, '28481800123', '55500147', NOW)).toMatchObject({ ok: true })
    expect(await db.first("SELECT action FROM audit_log WHERE action = 'booking.login_unlocked'")).toBeTruthy()
  })
  test('an unknown booking is refused', async () => {
    expect(await unlockLogin(db, 'nope', staffId)).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('nextStep', () => {
  const base = { status: 'pending' as const, amount: 1150, paid: 0, remaining: 1150, hold_until: null, depart_date: '2026-12-18', missing: [] as { name: string; kind: 'passport' | 'residence' | 'photo' | 'visa'; unclear: boolean }[] }
  test('paying comes first: to hold the seat, then the rest', () => {
    expect(nextStep(base)).toMatchObject({ kind: 'pay', title: 'ادفع لتثبيت مقعدك: 1,150 ريال' })
    expect(nextStep({ ...base, paid: 575, remaining: 575 })).toMatchObject({ kind: 'pay', title: 'ادفع الباقي: 575 ريال' })
  })
  test('a receipt under review asks for nothing but patience', () => {
    expect(nextStep({ ...base, status: 'review' })).toMatchObject({ kind: 'wait' })
  })
  test('then the documents: a picture to redo before one never sent', () => {
    const missing = [{ name: 'سعيد', kind: 'passport' as const, unclear: false }, { name: 'محمد', kind: 'photo' as const, unclear: true }]
    expect(nextStep({ ...base, status: 'paid', paid: 1150, remaining: 0, missing })).toMatchObject({ kind: 'docs', title: 'أعد رفع الصورة الشخصية لـ محمد' })
    expect(nextStep({ ...base, status: 'paid', paid: 1150, remaining: 0, missing: [missing[0]] })).toMatchObject({ kind: 'docs', title: 'ارفع صورة الجواز لـ سعيد' })
  })
  test('nothing left to do, or a closed booking', () => {
    expect(nextStep({ ...base, status: 'paid', paid: 1150, remaining: 0 })).toMatchObject({ kind: 'ready', title: 'كل شيء جاهز' })
    expect(nextStep({ ...base, status: 'cancelled' })).toBeNull()
  })
})
