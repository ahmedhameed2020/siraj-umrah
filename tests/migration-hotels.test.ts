import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { createDb } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { memoryD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const DIR = fileURLToPath(new URL('../migrations', import.meta.url))

test('adding hotels keeps every room and everyone already placed in one', async () => {
  const d1 = memoryD1()
  const files = readdirSync(DIR).sort()
  for (const f of files.filter((f) => f < '0016')) await d1.exec(readFileSync(`${DIR}/${f}`, 'utf8'))
  const db = createDb(d1)
  // Booking today reads bus sizes; on this older schema a stand-in table answers that, then goes before the later migrations.
  await d1.exec('CREATE TABLE buses (trip_id TEXT, no INTEGER, seats INTEGER)')
  // Booking also looks for «ادعُ أهلك» credit: empty stand-ins answer that, and go with the buses one.
  await d1.exec(`CREATE TABLE booking_adjustments (id TEXT, booking_id TEXT, amount INTEGER, kind TEXT, reason TEXT, coupon_id TEXT, phone_key TEXT);
    CREATE TABLE coupons (id TEXT, kind TEXT, referrer_key TEXT);
    CREATE TABLE referral_rewards (id TEXT, coupon_id TEXT, referrer_key TEXT, referred_booking_id TEXT, amount INTEGER, year TEXT)`)
  // And it saves the pilgrim's language (0038): a stand-in column, dropped with the others.
  await d1.exec(`ALTER TABLE bookings ADD COLUMN lang TEXT NOT NULL DEFAULT 'ar'`)
  const r = await createBooking(db, registration({ lead: person({ passport_no: passportNo(1), qid: '28481800001' }) }), new Date('2026-12-01T10:00:00Z'))
  if (!r.ok) throw new Error('booking')
  await db.batch([
    { sql: "INSERT INTO rooms (id, trip_id, label, kind, capacity) VALUES ('r1', ?, '401', 'men', 4)", params: [TRIP_ID] },
    { sql: "UPDATE pilgrims SET room_id = 'r1' WHERE booking_id = ?", params: [r.bookingId] },
  ])

  await d1.exec('DROP TABLE buses; DROP TABLE booking_adjustments; DROP TABLE coupons; DROP TABLE referral_rewards; ALTER TABLE bookings DROP COLUMN lang')
  for (const f of files.filter((f) => f >= '0016')) await d1.exec(readFileSync(`${DIR}/${f}`, 'utf8'))

  expect(await db.all('SELECT id, label, hotel_id FROM rooms')).toEqual([{ id: 'r1', label: '401', hotel_id: `hotel-${TRIP_ID}-makkah` }])
  expect(await db.all('SELECT room_id, madinah_room_id FROM pilgrims WHERE booking_id = ?', r.bookingId)).toEqual([{ room_id: 'r1', madinah_room_id: null }])
  expect(await db.all('PRAGMA foreign_key_check')).toEqual([])
})
