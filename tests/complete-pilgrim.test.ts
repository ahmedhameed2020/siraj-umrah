import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { completePilgrim, gapsOf } from '@/lib/complete'
import { importBookings } from '@/lib/importBookings'
import type { ImportRow } from '@/lib/importList'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID } from './helpers/fixtures'

const NOW = new Date('2026-12-02T08:00:00Z')
const TODAY = '2026-12-02'
let db: Db
let bookingId: string
let pilgrimId: string

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  line: 2, name_ar: 'خالد سمير', name_en: '', qid: '28581800123', passport_no: '', passport_expiry: '', birth_date: '',
  gender: '', nationality: 'مصري', phone: '+97433001122', note: '', missing: [], problems: [], ...over,
})

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row(), row({ name_ar: 'سامي', qid: '28581800999', passport_no: 'B7654321' })] }, admin.id, NOW)
  const p = await db.first<{ id: string; booking_id: string }>(`SELECT id, booking_id FROM pilgrims WHERE name_ar = 'خالد سمير'`)
  bookingId = p!.booking_id; pilgrimId = p!.id
})

describe('gapsOf', () => {
  test('lists the empty fields a pilgrim can fill', async () => {
    const p = await db.first<Record<string, string>>('SELECT * FROM pilgrims WHERE id = ?', pilgrimId)
    expect(gapsOf(p!)).toEqual(['name_en', 'gender', 'birth_date', 'passport_no', 'passport_expiry'])
  })
})

describe('completePilgrim', () => {
  const full = { name_en: 'khaled samir', gender: 'male', birth_date: '1985-03-07', passport_no: 'a12345678', passport_expiry: '2031-06-05' }

  test('fills the empty fields, cleaned', async () => {
    expect(await completePilgrim(db, bookingId, pilgrimId, full, TODAY)).toEqual({ ok: true, filled: ['name_en', 'gender', 'birth_date', 'passport_no', 'passport_expiry'] })
    expect(await db.first('SELECT name_en, gender, birth_date, passport_no, passport_expiry, passport_warning FROM pilgrims WHERE id = ?', pilgrimId))
      .toEqual({ name_en: 'KHALED SAMIR', gender: 'male', birth_date: '1985-03-07', passport_no: 'A12345678', passport_expiry: '2031-06-05', passport_warning: 0 })
  })

  test('never changes a field the office already filled', async () => {
    const r = await completePilgrim(db, bookingId, pilgrimId, { ...full, nationality: 'سوري' }, TODAY)
    expect(r).toMatchObject({ ok: true })
    expect(await db.first('SELECT nationality FROM pilgrims WHERE id = ?', pilgrimId)).toEqual({ nationality: 'مصري' })
  })

  test('saves what is right now and leaves the rest for later', async () => {
    const r = await completePilgrim(db, bookingId, pilgrimId, { name_en: 'KHALED SAMIR', passport_expiry: '2020-01-01', gender: '' }, TODAY)
    expect(r).toEqual({ ok: true, filled: ['name_en'], errors: { passport_expiry: 'هذا الجواز منتهي' } })
  })

  test('a passport already on the trip is refused', async () => {
    const r = await completePilgrim(db, bookingId, pilgrimId, { passport_no: 'B7654321' }, TODAY)
    expect(r).toEqual({ ok: true, filled: [], errors: { passport_no: 'رقم الجواز مسجّل في هذه الرحلة. تواصل مع المكتب.' } })
  })

  test('only a pilgrim on the signed-in booking', async () => {
    const other = await db.first<{ id: string }>(`SELECT id FROM pilgrims WHERE name_ar = 'سامي'`)
    expect(await completePilgrim(db, bookingId, other!.id, full, TODAY)).toEqual({ ok: false, error: 'not_found' })
  })

  test('a short passport is flagged for the office', async () => {
    await completePilgrim(db, bookingId, pilgrimId, { passport_expiry: '2027-02-01' }, TODAY)
    expect(await db.first('SELECT passport_warning FROM pilgrims WHERE id = ?', pilgrimId)).toEqual({ passport_warning: 1 })
  })

  test('the change is logged', async () => {
    await completePilgrim(db, bookingId, pilgrimId, full, TODAY)
    expect(await db.first(`SELECT action FROM audit_log WHERE action = 'pilgrim.completed' AND entity_id = ?`, pilgrimId)).toEqual({ action: 'pilgrim.completed' })
  })
})
