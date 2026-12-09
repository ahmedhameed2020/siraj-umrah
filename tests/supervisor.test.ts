import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { saveBusInfo } from '@/lib/buses'
import { addHotel, addRoom, assignRoom } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { supervisorDay } from '@/lib/supervisor'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
const BUS = { plate: '123456', driver_name: 'سائق تجريبي', driver_phone: '+97455500111', supervisor_name: 'مشرف تجريبي', supervisor_phone: '+97455500999', depart_time: '16:00' }
let db: Db
let staffId: string
let leadId: string
let otherId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  staffId = a.id
  const one = await createBooking(db, registration(), NOW)
  const two = await createBooking(db, registration({ lead: person({ passport_no: 'B22222222', qid: '28481800124', name_ar: 'معتمر ثان', needs_assistance: true }) }), NOW)
  if (!one.ok || !two.ok) throw new Error('booking')
  leadId = (await db.first<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ?', one.bookingId))!.id
  otherId = (await db.first<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ?', two.bookingId))!.id
  await db.run('UPDATE pilgrims SET bus_no = 1, seat_no = 7 WHERE id = ?', leadId)
  await db.run('UPDATE pilgrims SET bus_no = 2, seat_no = 3 WHERE id = ?', otherId)
  if (!(await saveBusInfo(db, TRIP_ID, 1, BUS, staffId)).ok) throw new Error('bus')
})

describe("the supervisor's day", () => {
  test('one bus: its riders with phone, seat and help flag, and the bus details', async () => {
    const d = await supervisorDay(db, TRIP_ID, 1, '2026-12-18')
    expect(d.riders.map((r) => r.pilgrim_id)).toEqual([leadId])
    expect(d.riders[0]).toMatchObject({ seat_no: 7, bus_no: 1, needs_assistance: 0 })
    expect(d.riders[0].phone).toBeTruthy()
    expect(d.bus).toMatchObject({ no: 1, driver_name: 'سائق تجريبي', depart_time: '16:00' })
    expect(d.leg).toBe('go')
  })

  test('all buses: everyone, and those needing help listed apart', async () => {
    const d = await supervisorDay(db, TRIP_ID, null, '2026-12-18')
    expect(d.riders).toHaveLength(2)
    expect(d.bus).toBeNull()
    expect(d.needHelp.map((r) => r.pilgrim_id)).toEqual([otherId])
  })

  test('the Makkah room shows with its hotel', async () => {
    const h = await addHotel(db, TRIP_ID, 'makkah', 'فندق تجريبي', staffId)
    if (!h.ok) throw new Error('hotel')
    const room = await addRoom(db, TRIP_ID, { label: '512', kind: 'men', capacity: 4, hotel_id: h.id }, staffId)
    if (!room.ok) throw new Error('room')
    expect((await assignRoom(db, [leadId], room.id, staffId)).ok).toBe(true)
    const d = await supervisorDay(db, TRIP_ID, 1, '2026-12-19')
    expect(d.riders[0].makkah_room).toBe('512')
    expect(d.riders[0].makkah_hotel).toBe('فندق تجريبي')
  })

  test('boarding counts follow the leg: going out first, coming back near the end', async () => {
    await db.run("INSERT INTO boarding (pilgrim_id, leg, at) VALUES (?, 'go', '2026-12-18T12:50:00Z')", leadId)
    const going = await supervisorDay(db, TRIP_ID, 1, '2026-12-18')
    expect(going.boarded).toBe(1)
    const back = await supervisorDay(db, TRIP_ID, 1, '2026-12-27')
    expect(back.leg).toBe('back')
    expect(back.boarded).toBe(0)
  })
})
