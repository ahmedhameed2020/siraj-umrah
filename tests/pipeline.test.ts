import { beforeEach, describe, expect, test } from 'vitest'
import { markPaid, recordPayment, setBookingAmount } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { reviewDocument } from '@/lib/documents'
import { stageOrder, tripProgress } from '@/lib/pipeline'
import { setVisaStatus } from './helpers/visaStatus'
import { createBooking } from '@/lib/registration'
import { addRoom, assignBus, assignRoom } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { todayTasks } from '@/lib/today'
import { checkVisa } from '@/lib/visa'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string

async function book(n: number, overrides = {}) {
  const r = await createBooking(db, registration({ lead: person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}` }), ...overrides }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r
}
const addDoc = async (pilgrimId: string, kind: string, status = 'accepted') =>
  db.run('INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, ?, ?)', crypto.randomUUID(), pilgrimId, kind, 'k', status)
const allDocs = async (pilgrimId: string) => { for (const k of ['passport', 'residence', 'photo']) await addDoc(pilgrimId, k) }
/** Uploads the visa image and records that it matches, as staff do once the visa is in hand. */
const matchVisa = async (pilgrimId: string) => {
  await addDoc(pilgrimId, 'visa', 'uploaded')
  const r = await checkVisa(db, pilgrimId, { visa_no: '1', valid_from: '2026-12-01', valid_until: '2027-03-01', name_ok: true, passport_ok: true, nationality_ok: true, birth_ok: true, umrah_ok: true }, staffId)
  if (!r.ok || r.result !== 'match') throw new Error(JSON.stringify(r))
}
const stageOf = async (pilgrimId: string) => (await tripProgress(db, TRIP_ID)).find((r) => r.pilgrim_id === pilgrimId)!

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('tripProgress', () => {
  test('a pilgrim moves through documents, visa, payment and placement to ready', async () => {
    const b = await book(1)
    const id = b.pilgrims[0].id
    expect(await stageOf(id)).toMatchObject({ stage: 'docs', docs: 'missing', docs_missing: 3, visa: 'none', paid: 'none', placed: false })

    await addDoc(id, 'passport', 'uploaded'); await addDoc(id, 'residence'); await addDoc(id, 'photo')
    expect(await stageOf(id)).toMatchObject({ stage: 'docs', docs: 'review', docs_missing: 0 })
    const doc = await db.first<{ id: string }>("SELECT id FROM documents WHERE status = 'uploaded'")
    await reviewDocument(db, doc!.id, 'accepted', staffId, '')
    expect(await stageOf(id)).toMatchObject({ stage: 'visa', docs: 'done' })

    expect(await setVisaStatus(db, [id], 'applied', staffId)).toEqual({ ok: true, changed: 1 })
    expect(await stageOf(id)).toMatchObject({ stage: 'visa', visa: 'applied' })
    await setVisaStatus(db, [id], 'issued', staffId)
    expect(await stageOf(id)).toMatchObject({ stage: 'visa', visa: 'issued', visa_doc: 'missing' })
    await matchVisa(id)
    expect(await stageOf(id)).toMatchObject({ stage: 'pay', visa: 'issued', visa_doc: 'match' })

    await recordPayment(db, b.bookingId, 100, 'cash', staffId, NOW)
    expect(await stageOf(id)).toMatchObject({ stage: 'pay', paid: 'part' })
    await markPaid(db, b.bookingId, staffId, NOW, '')
    expect(await stageOf(id)).toMatchObject({ stage: 'place', paid: 'full' })

    const room = await addRoom(db, TRIP_ID, { label: '412', kind: 'men', capacity: 4 }, staffId)
    if (!room.ok) throw new Error('room')
    await assignRoom(db, [id], room.id, staffId)
    expect((await stageOf(id)).stage).toBe('place')
    await assignBus(db, b.bookingId, 1, staffId)
    expect(await stageOf(id)).toMatchObject({ stage: 'ready', placed: true })
  })
  test('a trip without the visa service skips the visa step, and a visa-only booking needs no room or bus', async () => {
    const noVisa = await book(1, { service: 'trip' })
    await allDocs(noVisa.pilgrims[0].id)
    // Not a Gulf national, so their own visa is shown and matched with the papers.
    expect(await stageOf(noVisa.pilgrims[0].id)).toMatchObject({ stage: 'docs', visa: 'na', visa_need: 'own' })
    await matchVisa(noVisa.pilgrims[0].id)
    expect(await stageOf(noVisa.pilgrims[0].id)).toMatchObject({ stage: 'pay', visa: 'na' })

    const visaOnly = await book(2, { service: 'visa_only', roomType: undefined })
    const id = visaOnly.pilgrims[0].id
    await allDocs(id); await setVisaStatus(db, [id], 'issued', staffId); await matchVisa(id)
    await setBookingAmount(db, visaOnly.bookingId, 400, staffId, 'سعر التأشيرة'); await markPaid(db, visaOnly.bookingId, staffId, NOW, '')
    expect((await stageOf(id)).stage).toBe('ready')
  })
  test('an unclear document or a rejected visa is flagged, and cancelled bookings drop out', async () => {
    const b = await book(1)
    const id = b.pilgrims[0].id
    await addDoc(id, 'passport', 'unclear'); await addDoc(id, 'residence'); await addDoc(id, 'photo')
    expect(await stageOf(id)).toMatchObject({ stage: 'docs', docs: 'unclear' })
    expect(await setVisaStatus(db, [id], 'nonsense' as never, staffId)).toEqual({ ok: false, error: 'invalid' })
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", b.bookingId)
    expect(await tripProgress(db, TRIP_ID)).toEqual([])
  })
  test('changing the visa of several pilgrims at once is logged', async () => {
    const a = await book(1); const b = await book(2)
    expect(await setVisaStatus(db, [a.pilgrims[0].id, b.pilgrims[0].id, 'missing'], 'applied', staffId)).toEqual({ ok: true, changed: 2 })
    expect((await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'pilgrim.visa'"))!.n).toBe(2)
  })
})

describe('payment timing', () => {
  const visaReady = async () => (await todayTasks(db, TRIP_ID, NOW)).visaToApply
  test('when the trip collects payment first, an unpaid pilgrim waits at payment and is not offered for the visa', async () => {
    await db.run("UPDATE trips SET pay_timing = 'before' WHERE id = ?", TRIP_ID)
    const b = await book(1); const id = b.pilgrims[0].id
    await allDocs(id)
    expect((await stageOf(id)).stage).toBe('pay')
    expect(await visaReady()).toBe(0)
    await recordPayment(db, b.bookingId, 100, 'cash', staffId, NOW)
    expect((await stageOf(id)).stage).toBe('pay') // a deposit is not enough on this trip
    await markPaid(db, b.bookingId, staffId, NOW, '')
    expect((await stageOf(id)).stage).toBe('visa')
    expect(await visaReady()).toBe(1)
    expect(stageOrder('before')).toEqual(['docs', 'pay', 'visa', 'place', 'ready'])
    expect(stageOrder('after')).toEqual(['docs', 'visa', 'pay', 'place', 'ready'])
  })
  test('with a deposit, any payment opens the visa and the balance is due after it is issued', async () => {
    await db.run("UPDATE trips SET pay_timing = 'deposit' WHERE id = ?", TRIP_ID)
    const b = await book(1); const id = b.pilgrims[0].id
    await allDocs(id)
    expect((await stageOf(id)).stage).toBe('pay')
    await recordPayment(db, b.bookingId, 100, 'cash', staffId, NOW)
    expect((await stageOf(id)).stage).toBe('visa')
    await setVisaStatus(db, [id], 'issued', staffId); await matchVisa(id)
    expect(await stageOf(id)).toMatchObject({ stage: 'pay', paid: 'part' })
    await markPaid(db, b.bookingId, staffId, NOW, '')
    expect((await stageOf(id)).stage).toBe('place')
  })
})

describe('todayTasks', () => {
  test('lists what needs doing today, and nothing once it is done', async () => {
    const b = await book(1)
    const id = b.pilgrims[0].id
    await addDoc(id, 'passport', 'uploaded')
    await db.run("UPDATE bookings SET created_at = '2026-12-01T08:00:00.000Z'")
    let t = await todayTasks(db, TRIP_ID, NOW)
    expect(t.docsToReview).toMatchObject([{ booking_id: b.bookingId, kind: 'passport' }])
    expect(t.docsMissing).toMatchObject([{ booking_id: b.bookingId, missing: 2 }])
    expect(t.unpaid).toMatchObject([{ booking_id: b.bookingId, remaining: 1025 }])
    expect(t.visaToApply).toBe(0) // documents first
    expect(t.daily.at(-1)).toEqual({ day: '2026-12-01', people: 1 })
    expect(t.daily).toHaveLength(14)

    await db.run("UPDATE documents SET status = 'accepted'"); await addDoc(id, 'residence'); await addDoc(id, 'photo')
    t = await todayTasks(db, TRIP_ID, NOW)
    expect([t.docsToReview.length, t.docsMissing.length, t.visaToApply]).toEqual([0, 0, 1])
    await setVisaStatus(db, [id], 'issued', staffId); await matchVisa(id); await markPaid(db, b.bookingId, staffId, NOW, '')
    t = await todayTasks(db, TRIP_ID, NOW)
    expect([t.unpaid.length, t.visaToApply, t.unplaced]).toEqual([0, 0, 1])
    expect(t.stages).toEqual({ docs: 0, visa: 0, pay: 0, place: 1, ready: 0 })
  })
})

describe('room and bus apart', () => {
  test('progress says separately whether a pilgrim has a room and a bus', async () => {
    const r = await book(1)
    const id = r.pilgrims[0].id
    expect(await stageOf(id)).toMatchObject({ has_room: false, has_bus: false })
    const room = await addRoom(db, TRIP_ID, { label: '1', kind: 'men', capacity: 4 }, staffId)
    if (!room.ok) throw new Error('room')
    await assignRoom(db, [id], room.id, staffId)
    expect(await stageOf(id)).toMatchObject({ has_room: true, has_bus: false })
    await assignBus(db, r.bookingId, 1, staffId)
    expect(await stageOf(id)).toMatchObject({ has_room: true, has_bus: true })
  })
})
