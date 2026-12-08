import { beforeEach, describe, expect, test } from 'vitest'
import { cancelMany, deleteBooking, recordPayment, updatePilgrim } from '@/lib/admin'
import { bookingBoard } from '@/lib/board'
import { createDb, type Db } from '@/lib/db'
import { importBookings } from '@/lib/importBookings'
import type { ImportRow } from '@/lib/importList'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-02T08:00:00Z')
const TODAY = '2026-12-02'
let db: Db
let staff: string

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  line: 2, name_ar: 'خالد سمير', name_en: '', qid: '', passport_no: '', passport_expiry: '', birth_date: '',
  gender: '', nationality: 'مصري', phone: '+97433001122', note: '', missing: [], problems: [], ...over,
})
const ids = async () => (await db.all<{ id: string; name_ar: string }>('SELECT b.id, p.name_ar FROM bookings b JOIN pilgrims p ON p.booking_id = b.id AND p.is_lead = 1 ORDER BY b.number'))

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
})

describe('deleteBooking', () => {
  test('a booking entered by mistake, with no money and no documents, is removed for good and the removal is logged', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row()] }, staff, NOW)
    const [b] = await ids()
    expect(await deleteBooking(db, b.id, staff)).toEqual({ ok: true })
    expect(await db.first('SELECT COUNT(*) AS n FROM bookings')).toEqual({ n: 0 })
    expect(await db.first('SELECT COUNT(*) AS n FROM pilgrims')).toEqual({ n: 0 })
    const log = await db.first<{ detail: string }>(`SELECT detail FROM audit_log WHERE action = 'booking.deleted'`)
    expect(JSON.parse(log!.detail)).toMatchObject({ name: 'خالد سمير', people: 1 })
  })

  test('refuses when money was paid or recorded', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row()] }, staff, NOW)
    const [b] = await ids()
    await recordPayment(db, b.id, 100, 'cash', staff, NOW)
    expect(await deleteBooking(db, b.id, staff)).toEqual({ ok: false, error: 'has_payments' })
  })

  test('refuses when a document was uploaded', async () => {
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key) VALUES ('d1', ?, 'passport', 'k')`, r.pilgrims[0].id)
    expect(await deleteBooking(db, r.bookingId, staff)).toEqual({ ok: false, error: 'has_documents' })
  })
})

describe('cancelMany', () => {
  test('cancels the picked open bookings with one reason and counts what it skipped', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row(), row({ name_ar: 'سامي' }), row({ name_ar: 'منى' })] }, staff, NOW)
    const [a, b, c] = await ids()
    await cancelMany(db, [c.id], staff, 'قبلها')
    expect(await cancelMany(db, [a.id, b.id, c.id], staff, 'استيراد خاطئ')).toEqual({ cancelled: 2, skipped: 1 })
    expect(await cancelMany(db, [a.id], staff, '  ')).toEqual({ cancelled: 0, skipped: 1 })
  })
})

describe('possible duplicates', () => {
  test('two live bookings on the trip with the same Arabic name are flagged, whatever the spacing or hamza', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ name_ar: 'أحمد  علي' }), row({ name_ar: 'احمد علي', phone: '+97455550000' }), row({ name_ar: 'سامي' })] }, staff, NOW)
    const board = await bookingBoard(db, TRIP_ID, NOW)
    const flag = (name: string) => board.rows.find((r) => r.lead_name.replace(/\s+/g, ' ') === name)!.maybe_dup
    expect(flag('أحمد علي')).toBe(true)
    expect(flag('احمد علي')).toBe(true)
    expect(flag('سامي')).toBe(false)
  })

  test('a cancelled copy no longer counts', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ name_ar: 'منى' }), row({ name_ar: 'منى' })] }, staff, NOW)
    const [a] = await ids()
    await cancelMany(db, [a.id], staff, 'مكرر')
    const board = await bookingBoard(db, TRIP_ID, NOW)
    expect(board.rows.every((r) => !r.maybe_dup)).toBe(true)
  })
})

describe('staff edit of an imported pilgrim', () => {
  test('saves what is known and leaves the empty fields empty', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row()] }, staff, NOW)
    const p = await db.first<{ id: string }>('SELECT id FROM pilgrims')
    const r = await updatePilgrim(db, p!.id, { name_ar: 'خالد سمير محمد', name_en: '', nationality: 'مصري', gender: 'male' as const, birth_date: '', passport_no: 'A1234567', passport_expiry: '', phone: '+97433001122', resident: false }, staff, TODAY)
    expect(r).toEqual({ ok: true })
    expect(await db.first('SELECT name_ar, gender, passport_no, birth_date FROM pilgrims')).toEqual({ name_ar: 'خالد سمير محمد', gender: 'male', passport_no: 'A1234567', birth_date: '' })
  })

  test('a field that was filled cannot be emptied', async () => {
    const r0 = await createBooking(db, registration({ lead: person() }), NOW)
    if (!r0.ok) throw new Error('booking')
    const p = (await db.first<Record<string, unknown>>('SELECT * FROM pilgrims WHERE id = ?', r0.pilgrims[0].id))!
    const input = { ...p, qid: p.qid ?? undefined, birth_date: '', resident: !!p.resident, has_whatsapp: !!p.has_whatsapp, needs_assistance: !!p.needs_assistance } as unknown as Parameters<typeof updatePilgrim>[2]
    const r = await updatePilgrim(db, r0.pilgrims[0].id, input, staff, TODAY)
    expect(r).toMatchObject({ ok: false, error: 'invalid', fields: { birth_date: expect.any(String) } })
  })
})

describe('money is the owner’s', () => {
  test('the export for staff carries no amounts', async () => {
    const { exportRows } = await import('@/lib/admin')
    await createBooking(db, registration(), NOW)
    const [staffRow] = await exportRows(db, TRIP_ID, 'booking')
    expect(Object.keys(staffRow)).not.toEqual(expect.arrayContaining(['المدفوع']))
    expect(staffRow).not.toHaveProperty('سعر الفرد')
    expect(staffRow).not.toHaveProperty('إجمالي الحجز')
    const [ownerRow] = await exportRows(db, TRIP_ID)
    expect(ownerRow).toHaveProperty('المدفوع')
  })

  test('a supervisor gets names, phones, bus and seat, but no identity numbers, birth dates or money', async () => {
    const { exportRows } = await import('@/lib/admin')
    await createBooking(db, registration(), NOW)
    const [row] = await exportRows(db, TRIP_ID, 'supervisor')
    for (const k of ['رقم البطاقة', 'رقم الجواز', 'انتهاء الجواز', 'تنبيه الجواز', 'تاريخ الميلاد', 'المدفوع', 'سعر الفرد'])
      expect(row).not.toHaveProperty(k)
    for (const k of ['رقم الحجز', 'الاسم بالعربية', 'الجوال', 'الطوارئ', 'يحتاج مساعدة', 'الحافلة', 'المقعد'])
      expect(row).toHaveProperty(k)
    const [booking] = await exportRows(db, TRIP_ID, 'booking')
    expect(booking).toHaveProperty('رقم الجواز')
  })

  test('the board says whether a booking paid nothing, part or all without amounts', async () => {
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    await recordPayment(db, r.bookingId, 100, 'cash', staff, NOW)
    const board = await bookingBoard(db, TRIP_ID, NOW)
    expect(board.rows[0].pay_state).toBe('part')
  })
})
