import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { listOpenTrips, seatsTaken } from '@/lib/trips'
import { verifySecret } from '@/lib/auth'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db

beforeEach(async () => { db = createDb(await migratedD1()) })

/** Fills the trip with single-person paid bookings until `seats` are taken. */
async function fillSeats(seats: number) {
  for (let i = 1; i <= seats; i++) {
    const result = await createBooking(db, registration({
      service: 'trip', lead: person({ passport_no: passportNo(i), qid: undefined }),
    }), NOW)
    if (!result.ok) throw new Error(`fixture booking ${i} failed: ${result.error}`)
  }
}

describe('createBooking', () => {
  test('a lead with one companion on the visa package costs 2050 and holds two seats for 48 hours', async () => {
    const result = await createBooking(db, registration({
      companions: [person({ name_ar: 'أحمد محمد', passport_no: 'A22222222', relation: 'ابن', phone: undefined, emergency_name: undefined, emergency_phone: undefined })],
    }), NOW)
    expect(result).toMatchObject({ ok: true, amount: 2050 })
    if (!result.ok) return
    expect(result.number).toMatch(/^SH-1218-\d{3}$/)
    expect(result.accessCode).toMatch(/^\d{6}$/)
    const booking = await db.first<Record<string, unknown>>('SELECT * FROM bookings WHERE id = ?', result.bookingId)
    expect(booking).toMatchObject({ status: 'pending', people_count: 2, hold_until: '2026-12-03T10:00:00.000Z' })
    expect(await db.all('SELECT id FROM pilgrims WHERE booking_id = ?', result.bookingId)).toHaveLength(2)
    expect(await seatsTaken(db, TRIP_ID)).toBe(2)
  })

  test('only the hash of the access code is stored', async () => {
    const result = await createBooking(db, registration(), NOW)
    if (!result.ok) throw new Error(result.error)
    const row = await db.first<{ code_hash: string; code_salt: string }>('SELECT code_hash, code_salt FROM bookings WHERE id = ?', result.bookingId)
    expect(row!.code_hash).not.toContain(result.accessCode)
    expect(await verifySecret(result.accessCode, row!.code_hash, row!.code_salt)).toBe(true)
  })

  test('booking numbers count up within a trip', async () => {
    const first = await createBooking(db, registration(), NOW)
    const second = await createBooking(db, registration({ lead: person({ passport_no: 'B00000002' }) }), NOW)
    expect(first).toMatchObject({ ok: true, number: 'SH-1218-001' })
    expect(second).toMatchObject({ ok: true, number: 'SH-1218-002' })
  })

  test('visa only has no amount, a VS number, and takes no seat', async () => {
    const result = await createBooking(db, registration({ service: 'visa_only', roomType: undefined }), NOW)
    expect(result).toMatchObject({ ok: true, amount: null, number: 'VS-1218-001' })
    expect(await seatsTaken(db, TRIP_ID)).toBe(0)
  })

  test('a booking that would exceed capacity is refused and inserts nothing', async () => {
    await fillSeats(97)
    const result = await createBooking(db, registration({
      lead: person({ passport_no: 'Z00000001' }), companions: [person({ passport_no: 'Z00000002', relation: 'ابن' })],
    }), NOW)
    expect(result).toEqual({ ok: false, error: 'trip_full' })
    expect(await seatsTaken(db, TRIP_ID)).toBe(97)
    expect(await db.first(`SELECT 1 FROM pilgrims WHERE passport_no = 'Z00000001'`)).toBeNull()
  })

  test('two bookings racing for the last seat: exactly one succeeds', async () => {
    await fillSeats(97)
    const results = await Promise.all([
      createBooking(db, registration({ service: 'trip', lead: person({ passport_no: 'R00000001' }) }), NOW),
      createBooking(db, registration({ service: 'trip', lead: person({ passport_no: 'R00000002' }) }), NOW),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: 'trip_full' })
    expect(await seatsTaken(db, TRIP_ID)).toBe(98)
  })

  test('a passport already registered on this trip is refused', async () => {
    await createBooking(db, registration(), NOW)
    const again = await createBooking(db, registration(), NOW)
    expect(again).toEqual({ ok: false, error: 'duplicate_passport' })
  })

  test('the same passport twice inside one submission is refused as invalid', async () => {
    const result = await createBooking(db, registration({ companions: [person({ relation: 'ابن' })] }), NOW)
    expect(result).toMatchObject({ ok: false, error: 'invalid' })
  })

  test('Arabic-Indic digits in the passport number and phone are stored as ASCII', async () => {
    const result = await createBooking(db, registration({ lead: person({ passport_no: 'A١٢٣ ٤٥٦', phone: '+٩٧٤ ٥٥٥٠ ٠١٤٧' }) }), NOW)
    if (!result.ok) throw new Error(result.error)
    const row = await db.first('SELECT passport_no, phone FROM pilgrims WHERE booking_id = ?', result.bookingId)
    expect(row).toEqual({ passport_no: 'A123456', phone: '+97455500147' })
  })

  test('the emergency contact is optional', async () => {
    const result = await createBooking(db, registration({ lead: person({ emergency_name: '', emergency_phone: '' }) }), NOW)
    expect(result).toMatchObject({ ok: true })
    expect(await db.first('SELECT emergency_name, emergency_phone FROM pilgrims')).toEqual({ emergency_name: null, emergency_phone: null })
  })

  test('terms must be accepted', async () => {
    const result = await createBooking(db, registration({ acceptedTerms: false }), NOW)
    expect(result).toMatchObject({ ok: false, error: 'invalid' })
    if (!result.ok && result.error === 'invalid') expect(result.fields).toHaveProperty('acceptedTerms')
  })

  test('a booking without a room gets the base price and leaves the room for the office to assign', async () => {
    const result = await createBooking(db, registration({ roomType: undefined }), NOW)
    expect(result).toMatchObject({ ok: true, amount: 1025 })
    expect(await db.first('SELECT room_type FROM bookings')).toEqual({ room_type: null })
  })

  test('a passport expiring one day short of six months is accepted with a warning flag', async () => {
    const result = await createBooking(db, registration({ lead: person({ passport_expiry: '2027-06-17' }) }), NOW)
    if (!result.ok) throw new Error(result.error)
    const row = await db.first('SELECT passport_warning FROM pilgrims WHERE booking_id = ?', result.bookingId)
    expect(row).toEqual({ passport_warning: 1 })
  })

  test('a draft trip does not accept bookings', async () => {
    await db.run(`UPDATE trips SET status = 'draft' WHERE id = ?`, TRIP_ID)
    expect(await createBooking(db, registration(), NOW)).toEqual({ ok: false, error: 'trip_closed' })
  })

  test('registration closes after the last registration date', async () => {
    const late = await createBooking(db, registration(), new Date('2026-12-11T00:30:00Z'))
    expect(late).toEqual({ ok: false, error: 'trip_closed' })
  })
})

describe('pricing by room and age', () => {
  const child = (birth_date: string, n: number) => person({ birth_date, passport_no: passportNo(n), relation: 'ابن' })
  const band = (id: string, label: string, underAge: number, noVisa: number, withVisa: number, takesSeat: number) => ({
    sql: 'INSERT INTO trip_child_bands (id, trip_id, label, under_age, price_no_visa, price_with_visa, takes_seat) VALUES (?, ?, ?, ?, ?, ?, ?)',
    params: [id, TRIP_ID, label, underAge, noVisa, withVisa, takesSeat],
  })
  const addBands = () => db.batch([band('b1', 'رضيع', 2, 0, 300, 0), band('b2', 'طفل', 12, 400, 850, 1)])

  test('the amount is the sum of each person\'s price, stored per pilgrim', async () => {
    await addBands()
    const result = await createBooking(db, registration({ companions: [child('2018-06-01', 1), child('2025-11-01', 2)] }), NOW)
    expect(result).toMatchObject({ ok: true, amount: 2175 })
    const prices = await db.all<{ price: number; takes_seat: number }>('SELECT price, takes_seat FROM pilgrims ORDER BY birth_date')
    expect(prices).toEqual([{ price: 1025, takes_seat: 1 }, { price: 850, takes_seat: 1 }, { price: 300, takes_seat: 0 }])
  })

  test('an infant on a lap does not use a bus seat', async () => {
    await addBands()
    await createBooking(db, registration({ companions: [child('2025-11-01', 1)] }), NOW)
    expect(await seatsTaken(db, TRIP_ID)).toBe(1)
    expect(await db.first('SELECT people_count, seats FROM bookings')).toEqual({ people_count: 2, seats: 1 })
  })

  test('a room the trip has no price for is refused', async () => {
    const result = await createBooking(db, registration({ roomType: 'triple' }), NOW)
    expect(result).toMatchObject({ ok: false, error: 'invalid' })
    if (!result.ok && result.error === 'invalid') expect(result.fields).toHaveProperty('roomType')
  })

  test('the person who books must be an adult', async () => {
    const result = await createBooking(db, registration({ lead: person({ birth_date: '2012-01-01' }) }), NOW)
    expect(result).toMatchObject({ ok: false, error: 'invalid' })
    if (!result.ok && result.error === 'invalid') expect(result.fields).toHaveProperty('birth_date')
  })
})

describe('payment deadline', () => {
  test('a trip with no deadline holds the seat without an expiry', async () => {
    await db.run('UPDATE trips SET hold_hours = NULL')
    await createBooking(db, registration(), NOW)
    expect(await db.first('SELECT hold_until FROM bookings')).toEqual({ hold_until: null })
  })
  test('a trip with a 24-hour deadline holds the seat for 24 hours', async () => {
    await db.run('UPDATE trips SET hold_hours = 24')
    await createBooking(db, registration(), NOW)
    expect(await db.first('SELECT hold_until FROM bookings')).toEqual({ hold_until: '2026-12-02T10:00:00.000Z' })
  })
})

describe('visitors without a residence permit', () => {
  test('a visitor books with a passport only and is stored as a non-resident', async () => {
    const result = await createBooking(db, registration({ lead: person({ resident: false, qid: undefined, phone: '+201001234567' }) }), NOW)
    expect(result).toMatchObject({ ok: true })
    expect(await db.first('SELECT resident, qid, phone FROM pilgrims')).toEqual({ resident: 0, qid: null, phone: '+201001234567' })
  })
  test('a person with a Qatari ID is stored as a resident', async () => {
    await createBooking(db, registration(), NOW)
    expect(await db.first('SELECT resident FROM pilgrims')).toEqual({ resident: 1 })
  })
})

describe('seatsTaken', () => {
  test('counts pending, review and paid trip bookings, not expired ones or visa-only requests', async () => {
    const ids: string[] = []
    for (const [n, service, people] of [[1, 'trip', 2], [2, 'trip_visa', 3], [3, 'trip', 1], [4, 'visa_only', 4]] as const) {
      const companions = Array.from({ length: people - 1 }, (_, k) => person({ passport_no: `C${n}${k}000000`, relation: 'ابن' }))
      const r = await createBooking(db, registration({ service, roomType: service === 'visa_only' ? undefined : 'quad', lead: person({ passport_no: passportNo(n) }), companions }), NOW)
      if (!r.ok) throw new Error(r.error)
      ids.push(r.bookingId)
    }
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, ids[0])
    await db.run(`UPDATE bookings SET status = 'expired' WHERE id = ?`, ids[2])
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, ids[3])
    expect(await seatsTaken(db, TRIP_ID)).toBe(5)
  })
})

describe('listOpenTrips', () => {
  const addTrip = (id: string, depart: string, until: string, status: string) => db.run(
    `INSERT INTO trips (id, name, depart_date, return_date, register_until, buses, hotel, price_no_visa, price_with_visa, status)
     VALUES (?, ?, ?, ?, ?, 1, 'الرابح', 600, 1050, ?)`, id, `رحلة ${id}`, depart, depart, until, status)

  test('lists trips still open for registration, nearest first', async () => {
    await addTrip('feb', '2027-02-10', '2027-02-01', 'open')
    await addTrip('jan', '2027-01-15', '2027-01-08', 'open')
    await addTrip('draft', '2027-03-01', '2027-02-20', 'draft')
    expect((await listOpenTrips(db, '2026-12-01')).map((t) => t.id)).toEqual([TRIP_ID, 'jan', 'feb'])
  })
  test('a trip past its last registration date is left out', async () => {
    await addTrip('jan', '2027-01-15', '2027-01-08', 'open')
    expect((await listOpenTrips(db, '2026-12-11')).map((t) => t.id)).toEqual(['jan'])
  })
})
