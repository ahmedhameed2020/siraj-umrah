import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { requiredKinds, saveDocumentAsStaff, type DocumentKind } from '@/lib/documents'
import { tripProgress } from '@/lib/pipeline'
import { setVisaStatus } from './helpers/visaStatus'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { checkVisa, visaNeed, visaChecks } from '@/lib/visa'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'
import type { BucketLike } from '@/lib/env'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
const files = new Map<string, Uint8Array>()
const bucket = {
  put: async (k: string, v: ArrayBuffer) => { files.set(k, new Uint8Array(v)) },
  get: async () => null, delete: async (k: string) => { files.delete(k) },
} as unknown as BucketLike
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
const ALL = { name_ok: true, passport_ok: true, nationality_ok: true, birth_ok: true, umrah_ok: true, visa_no: '6012345678', valid_from: '2026-12-10', valid_until: '2027-03-10' }

async function book(service: 'trip' | 'trip_visa' | 'visa_only', nationality = 'مصري') {
  const r = await createBooking(db, registration({ service, lead: person({ passport_no: passportNo(1), nationality }) }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return { bookingId: r.bookingId, pilgrimId: r.pilgrims[0].id }
}
const upload = (pilgrimId: string, kind: DocumentKind) => saveDocumentAsStaff(db, bucket, { pilgrimId, kind, bytes: JPEG }, staffId)
const stage = async (id: string) => (await tripProgress(db, TRIP_ID)).find((r) => r.pilgrim_id === id)!

beforeEach(async () => {
  files.clear()
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('who needs a visa image', () => {
  test('the campaign’s visa, the traveller’s own, or none for Gulf nationals on the trip alone', () => {
    expect(visaNeed('trip_visa', 'مصري')).toBe('campaign')
    expect(visaNeed('visa_only', 'قطري')).toBe('campaign')
    expect(visaNeed('trip', 'مصري')).toBe('own')
    expect(visaNeed('trip', 'قطري')).toBe('none')
    expect(visaNeed('trip', 'سعودي')).toBe('none')
  })

  test('someone bringing their own visa is asked for its image with the other papers', () => {
    expect(requiredKinds(true, true)).toEqual(['passport', 'residence', 'photo', 'visa'])
    expect(requiredKinds(false)).toEqual(['passport', 'photo'])
  })
})

describe('matching a visa', () => {
  test('all points ticked and dates covering the trip: the visa matches and its image is accepted', async () => {
    const { pilgrimId } = await book('trip_visa')
    const doc = await upload(pilgrimId, 'visa')
    if (!doc.ok) throw new Error('upload')
    expect(await checkVisa(db, pilgrimId, ALL, staffId)).toEqual({ ok: true, result: 'match', problems: [] })
    expect(await db.first('SELECT status FROM documents WHERE id = ?', doc.id)).toEqual({ status: 'accepted' })
    const [row] = await visaChecks(db, (await db.first<{ booking_id: string }>('SELECT booking_id FROM pilgrims WHERE id = ?', pilgrimId))!.booking_id)
    expect(row).toMatchObject({ pilgrim_id: pilgrimId, result: 'match', visa_no: '6012345678' })
  })

  test('a point left unticked or dates that miss the trip make it a mismatch, with the reasons on the image', async () => {
    const { pilgrimId } = await book('trip_visa')
    const doc = await upload(pilgrimId, 'visa')
    if (!doc.ok) throw new Error('upload')
    const result = await checkVisa(db, pilgrimId, { ...ALL, name_ok: false, valid_until: '2026-12-20' }, staffId)
    expect(result).toEqual({ ok: true, result: 'mismatch', problems: ['name', 'dates'] })
    const saved = await db.first<{ status: string; note: string }>('SELECT status, note FROM documents WHERE id = ?', doc.id)
    expect(saved).toMatchObject({ status: 'unclear' })
    expect(saved!.note).toContain('الاسم')
    expect(saved!.note).toContain('مدة التأشيرة')
  })

  test('a passport that ends within six months of travel is flagged without being ticked', async () => {
    const r = await createBooking(db, registration({ service: 'trip_visa', lead: person({ passport_no: passportNo(2), passport_expiry: '2027-02-01' }) }), NOW)
    if (!r.ok) throw new Error('booking')
    const id = r.pilgrims[0].id
    await upload(id, 'visa')
    expect(await checkVisa(db, id, ALL, staffId)).toEqual({ ok: true, result: 'mismatch', problems: ['passport_validity'] })
  })

  test('there is nothing to match without a visa image, and bad dates are refused', async () => {
    const { pilgrimId } = await book('trip_visa')
    expect(await checkVisa(db, pilgrimId, ALL, staffId)).toEqual({ ok: false, error: 'no_image' })
    await upload(pilgrimId, 'visa')
    expect(await checkVisa(db, pilgrimId, { ...ALL, valid_from: '2026-13-01' }, staffId)).toEqual({ ok: false, error: 'invalid' })
  })

  test('a new image of the visa needs matching again', async () => {
    const { bookingId, pilgrimId } = await book('trip_visa')
    await upload(pilgrimId, 'visa')
    await checkVisa(db, pilgrimId, ALL, staffId)
    await upload(pilgrimId, 'visa')
    expect(await visaChecks(db, bookingId)).toEqual([])
  })
})

describe('the visa in the pilgrim’s progress', () => {
  test('a visa the campaign issued still waits in the visa stage until its image matches', async () => {
    const { pilgrimId } = await book('trip_visa')
    for (const k of ['passport', 'residence', 'photo'] as const) await upload(pilgrimId, k)
    await db.run("UPDATE documents SET status = 'accepted'")
    await setVisaStatus(db, [pilgrimId], 'issued', staffId)
    expect(await stage(pilgrimId)).toMatchObject({ stage: 'visa', visa_doc: 'missing' })
    await upload(pilgrimId, 'visa')
    expect(await stage(pilgrimId)).toMatchObject({ stage: 'visa', visa_doc: 'uploaded' })
    await checkVisa(db, pilgrimId, ALL, staffId)
    expect(await stage(pilgrimId)).toMatchObject({ visa_doc: 'match' })
    expect((await stage(pilgrimId)).stage).not.toBe('visa')
  })

  test('someone with their own visa is held at the papers until its image matches', async () => {
    const { pilgrimId } = await book('trip')
    for (const k of ['passport', 'residence', 'photo'] as const) await upload(pilgrimId, k)
    await db.run("UPDATE documents SET status = 'accepted'")
    expect(await stage(pilgrimId)).toMatchObject({ stage: 'docs', visa_need: 'own' })
    await upload(pilgrimId, 'visa')
    expect((await stage(pilgrimId)).stage).toBe('docs')
    await checkVisa(db, pilgrimId, ALL, staffId)
    expect((await stage(pilgrimId)).stage).not.toBe('docs')
  })

  test('a Gulf national on the trip alone needs no visa image', async () => {
    const { pilgrimId } = await book('trip', 'قطري')
    expect(await stage(pilgrimId)).toMatchObject({ visa_need: 'none', visa_doc: 'na' })
  })
})
