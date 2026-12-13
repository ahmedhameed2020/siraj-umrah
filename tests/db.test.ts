import { describe, expect, test } from 'vitest'
import { createDb } from '@/lib/db'
import { migratedD1 } from './helpers/d1'

describe('schema and seed', () => {
  test('the seed trip carries the agreed prices, buses and status', async () => {
    const db = createDb(await migratedD1())
    const trip = await db.first<Record<string, unknown>>('SELECT * FROM trips')
    expect(trip).toMatchObject({
      depart_date: '2026-12-18', return_date: '2026-12-28',
      price_no_visa: 575, price_with_visa: 1025,
      buses: 2, seats_per_bus: 49, status: 'open', hotel: 'الأرض المتميزة',
    })
  })

  test('settings hold every placeholder the pages read', async () => {
    const db = createDb(await migratedD1())
    const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings')
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    expect(Object.keys(settings).sort()).toEqual(
      ['address_national', 'bank_name', 'company_name_ar', 'company_name_en', 'email', 'fawran_cr', 'iban', 'ksa_supervisor_phone', 'license_no', 'license_until', 'map_url', 'meeting_point', 'office_address', 'phone', 'phone_2', 'phone_3', 'phone_4', 'review_url', 'verify_url', 'whatsapp_channel'],
    )
    expect(settings.phone).toBe('+974 7035 0263')
    expect(settings.office_address).toBe('أبو هامور، بجوار مركز مسيمير الصحي')
    expect(settings.email).toBe('sirajalharamayn@gmail.com')
    expect(settings.phone_4).toBe('+974 7797 7624')
    expect(settings.ksa_supervisor_phone).toBe('+966 53 687 2793')
    expect(settings.license_no).toBe('35')
    expect(settings.meeting_point).toContain('مقر الحملة')
    expect(Object.values(settings).some((v) => v.includes('['))).toBe(false)
  })

  test('a booking status outside the allowed set is refused', async () => {
    const db = createDb(await migratedD1())
    const trip = await db.first<{ id: string }>('SELECT id FROM trips')
    await expect(db.run(
      `INSERT INTO bookings (id, number, trip_id, service, people_count, pay_method, status, code_hash, code_salt)
       VALUES ('b1', 'SH-1218-001', ?, 'trip', 1, 'cash', 'bogus', 'h', 's')`, trip!.id,
    )).rejects.toThrow()
  })

  test('a batch that fails part-way leaves nothing behind', async () => {
    const db = createDb(await migratedD1())
    await expect(db.batch([
      { sql: `INSERT INTO settings (key, value) VALUES ('x', '1')`, params: [] },
      { sql: `INSERT INTO settings (key, value) VALUES ('phone', 'dup')`, params: [] },
    ])).rejects.toThrow()
    expect(await db.first(`SELECT 1 FROM settings WHERE key = 'x'`)).toBeNull()
  })
})
