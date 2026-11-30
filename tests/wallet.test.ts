import { beforeEach, describe, expect, test } from 'vitest'
import { recordPayment } from '@/lib/admin'
import { saveBusInfo, setSeat } from '@/lib/buses'
import { createDb, type Db } from '@/lib/db'
import { reviewDocument, savePilgrimDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { createBooking } from '@/lib/registration'
import { addHotel, addRoom, assignBus, assignRoom } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { downloadName, getWallet, meetingText, readyVisas, walletDocument, walletReceipt } from '@/lib/wallet'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1])
let db: Db
let staffId: string
let booking: Extract<Awaited<ReturnType<typeof createBooking>>, { ok: true }>

const ok = <T extends { ok: boolean }>(r: T) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }> }

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سعيد', resident: false, qid: undefined, passport_no: 'B7654321', relation: 'أب' })] }), NOW)
  if (!r.ok) throw new Error(r.error)
  booking = r
})

describe('the pilgrim wallet', () => {
  test('before anything is assigned: each person, nothing travel-related yet, no receipts', async () => {
    const w = await getWallet(db, booking.bookingId)
    expect(w.pilgrims.map((p) => p.name_ar)).toEqual(['محمد أحمد عبد الله', 'سعيد'])
    expect(w.pilgrims[0]).toMatchObject({ bus: null, makkah: null, madinah: null, documents: [] })
    expect(w.pilgrims[0].card).toBe(`https://sirajumrah.com/admin/b/${booking.pilgrims[0].id}`)
    expect(w.receipts).toEqual([])
  })

  test('bus and seat with the supervisor, rooms in both hotels, documents and receipts', async () => {
    const [lead, father] = booking.pilgrims.map((p) => p.id)
    ok(await assignBus(db, booking.bookingId, 1, staffId))
    ok(await saveBusInfo(db, TRIP_ID, 1, { plate: '123', driver_name: 'سالم', driver_phone: '55123456', supervisor_name: 'خالد', supervisor_phone: '+974 6612 3456', depart_time: '05:30' }, staffId))
    ok(await setSeat(db, lead, 7, staffId))
    const makkahRoom = ok(await addRoom(db, TRIP_ID, { label: '204', kind: 'men', capacity: 4 }, staffId))
    ok(await assignRoom(db, [lead, father], makkahRoom.id, staffId))
    const madinah = ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    const madinahRoom = ok(await addRoom(db, TRIP_ID, { label: '12', kind: 'men', capacity: 4, hotel_id: madinah.id }, staffId))
    ok(await assignRoom(db, [lead], madinahRoom.id, staffId, 'madinah'))
    const doc = ok(await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: lead, kind: 'passport', bytes: JPEG }))
    await reviewDocument(db, doc.id, 'accepted', staffId)
    await recordPayment(db, booking.bookingId, 500, 'cash', staffId, NOW)

    const w = await getWallet(db, booking.bookingId)
    expect(w.pilgrims[0]).toMatchObject({
      bus: { no: 1, seat: 7, depart_time: '05:30', supervisor_name: 'خالد', supervisor_phone: '+974 6612 3456' },
      makkah: { hotel: 'الأرض المتميزة', room: '204' },
      madinah: { hotel: 'دار الإيمان', room: '12' },
      documents: [{ id: doc.id, kind: 'passport', status: 'accepted' }],
    })
    expect(w.pilgrims[1]).toMatchObject({ bus: { no: 1, seat: null }, makkah: { room: '204' }, madinah: null })
    expect(w.receipts).toHaveLength(1)
    expect(w.receipts[0]).toMatchObject({ amount: 500, number: `${booking.number}-1` })
    // The driver's details stay with the office.
    expect(JSON.stringify(w)).not.toContain('سالم')
  })

  test('a document or receipt opens only for its own booking', async () => {
    const doc = ok(await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: JPEG }))
    await recordPayment(db, booking.bookingId, 500, 'cash', staffId, NOW)
    const receiptId = (await getWallet(db, booking.bookingId)).receipts[0].id
    const other = await createBooking(db, registration({ lead: person({ qid: '29999999999', passport_no: 'C1111111' }) }), NOW)
    if (!other.ok) throw new Error(other.error)

    expect(await walletDocument(db, booking.bookingId, doc.id)).toBe(true)
    expect(await walletDocument(db, other.bookingId, doc.id)).toBe(false)
    expect(await walletDocument(db, booking.bookingId, 'nope')).toBe(false)
    expect((await walletReceipt(db, booking.bookingId, receiptId))?.amount).toBe(500)
    expect(await walletReceipt(db, other.bookingId, receiptId)).toBeNull()
  })
})

describe('wallet helpers', () => {
  test('a visa is ready to show once the office has matched it', async () => {
    const [lead, father] = booking.pilgrims.map((p) => p.id)
    const v1 = ok(await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: lead, kind: 'visa', bytes: JPEG }))
    ok(await savePilgrimDocument(db, bucket, { bookingId: booking.bookingId, pilgrimId: father, kind: 'visa', bytes: JPEG }))
    expect(readyVisas(await getWallet(db, booking.bookingId))).toEqual([])
    await reviewDocument(db, v1.id, 'accepted', staffId)
    expect(readyVisas(await getWallet(db, booking.bookingId))).toEqual([{ pilgrimId: lead, name_ar: 'محمد أحمد عبد الله', documentId: v1.id }])
  })

  test('a downloaded document gets a plain file name with the right ending', () => {
    expect(downloadName('visa', 'application/pdf')).toBe('visa.pdf')
    expect(downloadName('passport', 'image/jpeg')).toBe('passport.jpg')
    expect(downloadName('photo', 'image/png')).toBe('photo.png')
    expect(downloadName('residence', 'image/webp')).toBe('residence.webp')
  })

  test('the meeting point reads without the map link written into it', () => {
    expect(meetingText('مقر الحملة في أبو هامور (مبنى 128). الموقع: https://maps.app.goo.gl/x')).toBe('مقر الحملة في أبو هامور (مبنى 128).')
    expect(meetingText(undefined)).toBe('مقر الحملة')
  })
})
