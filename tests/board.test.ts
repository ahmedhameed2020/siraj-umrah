import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, markSeen, recordPayment } from '@/lib/admin'
import { bookingBoard } from '@/lib/board'
import { createDb, type Db } from '@/lib/db'
import { setVisaStatus } from './helpers/visaStatus'
import { createBooking } from '@/lib/registration'
import { assignBus } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }

beforeEach(async () => {
  n = 0
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('bookingBoard', () => {
  test('a booking imported with gaps is marked incomplete', async () => {
    const { importBookings } = await import('@/lib/importBookings')
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [{ line: 2, name_ar: 'ناقص', name_en: '', qid: '', passport_no: 'Z1234567', passport_expiry: '', birth_date: '', gender: 'male', nationality: 'مصري', phone: '', note: '', missing: [], problems: [] }] }, staffId, NOW)
    const full = await createBooking(db, registration({ lead: someone() }), NOW)
    if (!full.ok) throw new Error('booking')
    const board = await bookingBoard(db, TRIP_ID, NOW)
    expect(board.rows.find((r) => r.lead_name === 'ناقص')!.incomplete).toBe(true)
    expect(board.rows.find((r) => r.id === full.bookingId)!.incomplete).toBe(false)
  })

  test('each booking carries what the list shows and filters on, and the counts cover every status', async () => {
    const fam = await createBooking(db, registration({ lead: someone({ name_ar: 'خالد سعيد', phone: '+97455512345' }), companions: [someone({ relation: 'زوجة', gender: 'female', phone: '' })] }), NOW)
    const solo = await createBooking(db, registration({ service: 'trip', lead: someone({ name_ar: 'سالم' }) }), new Date(NOW.getTime() - 30 * 3600_000))
    const gone = await createBooking(db, registration({ lead: someone({ name_ar: 'ملغى' }) }), NOW)
    if (!fam.ok || !solo.ok || !gone.ok) throw new Error('book')
    await db.run("INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES ('d1', ?, 'passport', 'k', 'uploaded')", fam.pilgrims[0].id)
    await setVisaStatus(db, [fam.pilgrims[0].id], 'issued', staffId)
    await recordPayment(db, solo.bookingId, 100, 'cash', staffId, NOW)
    await assignBus(db, solo.bookingId, 1, staffId)
    await cancelBooking(db, gone.bookingId, staffId, 'x')
    // Bookings are stamped by the database clock; pin them to the test's time.
    await db.run("UPDATE bookings SET created_at = ? WHERE id != ?", NOW.toISOString(), solo.bookingId)
    await db.run("UPDATE bookings SET created_at = ? WHERE id = ?", new Date(NOW.getTime() - 30 * 3600_000).toISOString(), solo.bookingId)

    await markSeen(db, solo.bookingId, NOW)
    const board = await bookingBoard(db, TRIP_ID, NOW)
    const f = board.rows.find((r) => r.id === fam.bookingId)!
    expect(f).toMatchObject({ lead_name: 'خالد سعيد', people: 2, docs_have: 1, docs_need: 6, docs_review: true, visa_done: 1, visa_need: 2, on_bus: false, is_new: true, paid: 0, remaining: 2050 })
    expect(f.search).toContain('97455512345')
    expect(f.search).toContain(fam.number.toLowerCase().replace(/-/g, ' '))
    expect(f.search).toContain('p00000001')
    const s = board.rows.find((r) => r.id === solo.bookingId)!
    expect(s).toMatchObject({ visa_need: 0, on_bus: true, is_new: false, paid: 100, remaining: 475 })
    expect(board.rows.find((r) => r.id === gone.bookingId)).toMatchObject({ status: 'cancelled', docs_need: 0 })
    expect(board.counts).toEqual({ all: 3, pending: 2, review: 0, paid: 0, cancelled: 1, expired: 0 })
  })

  test('a booking is new until staff open it, for two days at most', async () => {
    const a = await createBooking(db, registration({ lead: someone() }), NOW)
    const b = await createBooking(db, registration({ lead: someone() }), NOW)
    const c = await createBooking(db, registration({ lead: someone() }), NOW)
    if (!a.ok || !b.ok || !c.ok) throw new Error('book')
    const at = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString()
    await db.run('UPDATE bookings SET created_at = ? WHERE id = ?', at(30), a.bookingId)
    await db.run('UPDATE bookings SET created_at = ? WHERE id = ?', at(30), b.bookingId)
    await db.run('UPDATE bookings SET created_at = ? WHERE id = ?', at(50), c.bookingId)
    await markSeen(db, b.bookingId, NOW)
    const rows = (await bookingBoard(db, TRIP_ID, NOW)).rows
    const isNew = (id: string) => rows.find((r) => r.id === id)!.is_new
    expect([isNew(a.bookingId), isNew(b.bookingId), isNew(c.bookingId)]).toEqual([true, false, false])
  })
})
