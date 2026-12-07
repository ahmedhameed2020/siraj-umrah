import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { getVisaDetails, missingVisaDetails, saveVisaDetails } from '@/lib/visaDetails'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
let db: Db
let staffId: string
let pilgrimId: string

const full = {
  marital_status: 'married', occupation: 'مهندس', religion: 'muslim', birth_place: 'Cairo', passport_issue_date: '2022-03-01',
  passport_type: 'normal', residence_expiry: '2027-08-01', city: 'Doha', address: 'Building 12, Street 340, Zone 56',
  postcode: '00000', po_box: '1234', email: 'Pilgrim@Example.com ',
}

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  staffId = a.id
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  pilgrimId = r.pilgrims[0].id
})

describe('details the e-visa form asks for', () => {
  test('a pilgrim with nothing saved lacks every required one', async () => {
    expect(await getVisaDetails(db, pilgrimId)).toBeNull()
    expect(missingVisaDetails(null)).toEqual(['marital_status', 'occupation', 'religion', 'birth_place', 'passport_issue_date', 'residence_expiry', 'city', 'postcode', 'po_box', 'email'])
  })
  test('saved details are cleaned, kept, and logged with the staff member', async () => {
    expect(await saveVisaDetails(db, pilgrimId, full, staffId, '2026-12-07')).toEqual({ ok: true })
    const d = await getVisaDetails(db, pilgrimId)
    expect(d).toMatchObject({ ...full, email: 'pilgrim@example.com' })
    expect(missingVisaDetails(d)).toEqual([])
    const log = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'pilgrim.visa_details' AND entity_id = ?`, pilgrimId)
    expect(log?.n).toBe(1)
  })
  test('saving again replaces the earlier details; partial details may be saved and stay listed as missing', async () => {
    await saveVisaDetails(db, pilgrimId, full, staffId, '2026-12-07')
    expect(await saveVisaDetails(db, pilgrimId, { occupation: 'طبيب' }, staffId, '2026-12-07')).toEqual({ ok: true })
    const d = await getVisaDetails(db, pilgrimId)
    expect(d?.occupation).toBe('طبيب')
    expect(missingVisaDetails(d)).toContain('email')
  })
  test('a bad email, a choice outside the list, or impossible dates are refused and nothing is saved', async () => {
    const r = await saveVisaDetails(db, pilgrimId, { ...full, email: 'not-an-email', marital_status: 'other', passport_issue_date: '2027-01-01', residence_expiry: '2026-01-01' }, staffId, '2026-12-07')
    expect(r).toEqual({ ok: false, fields: ['marital_status', 'passport_issue_date', 'residence_expiry', 'email'] })
    expect(await getVisaDetails(db, pilgrimId)).toBeNull()
  })
  test('an unknown pilgrim is refused', async () => {
    expect(await saveVisaDetails(db, 'nope', full, staffId, '2026-12-07')).toEqual({ ok: false, fields: ['pilgrim'] })
  })
})

describe('when the pilgrim goes', () => {
  test('deleting the booking removes their visa details with it', async () => {
    const { deleteBooking } = await import('@/lib/admin')
    await saveVisaDetails(db, pilgrimId, full, staffId, '2026-12-07')
    const b = await db.first<{ booking_id: string }>('SELECT booking_id FROM pilgrims WHERE id = ?', pilgrimId)
    await db.run(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, b!.booking_id)
    const r = await deleteBooking(db, b!.booking_id, staffId)
    expect(r.ok).toBe(true)
    expect(await getVisaDetails(db, pilgrimId)).toBeNull()
  })
})
