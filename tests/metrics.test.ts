import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { recordPayment } from '@/lib/admin'
import { moneyBoard } from '@/lib/metrics'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
let db: Db
let staffId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  staffId = a.id
})

describe('the numbers board', () => {
  test('per trip: seats, bookings, people, collected and still owed', async () => {
    const one = await createBooking(db, registration(), NOW)
    const two = await createBooking(db, registration({ lead: person({ passport_no: 'B22222222', qid: '28481800124' }) }), NOW)
    if (!one.ok || !two.ok) throw new Error('booking')
    const owed = (await db.first<{ amount: number }>('SELECT amount FROM bookings WHERE id = ?', one.bookingId))!.amount
    await recordPayment(db, one.bookingId, 500, 'cash', staffId, NOW)

    const board = await moneyBoard(db, '2026-12-07')
    const t = board.trips.find((r) => r.id === TRIP_ID)!
    expect(t.bookings).toBe(2)
    expect(t.people).toBe(2)
    expect(t.seatsTaken).toBe(2)
    expect(t.capacity).toBeGreaterThan(0)
    expect(t.collected).toBe(500)
    expect(t.due).toBe(owed - 500 + owed)
    expect(t.unpaidBookings).toBe(2)
  })

  test('totals add the trips up, and trips long past are left out', async () => {
    await createBooking(db, registration(), NOW)
    const board = await moneyBoard(db, '2026-12-07')
    expect(board.totals.bookings).toBe(board.trips.reduce((n, t) => n + t.bookings, 0))
    expect(board.totals.due).toBe(board.trips.reduce((n, t) => n + t.due, 0))
    const later = await moneyBoard(db, '2027-06-01')
    expect(later.trips.find((r) => r.id === TRIP_ID)).toBeUndefined()
  })
})
