import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { MAX_DOCUMENT_BYTES, documentsFor, loadDocument, requiredKinds, reviewDocument, saveDocument, saveDocumentAsStaff, sniffType } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const PDF = new TextEncoder().encode('%PDF-1.7 fake')
const HTML = new TextEncoder().encode('<html><script>alert(1)</script>')

function memoryBucket() {
  const objects = new Map<string, { bytes: ArrayBuffer; type?: string }>()
  const bucket: BucketLike = {
    put: async (key, value, options) => { objects.set(key, { bytes: value, type: options?.httpMetadata?.contentType }) },
    get: async (key) => {
      const o = objects.get(key)
      return o ? { body: new Blob([o.bytes]).stream(), httpMetadata: { contentType: o.type } } : null
    },
    delete: async (key) => { objects.delete(key) },
  }
  return { bucket, objects }
}

let db: Db
let store: ReturnType<typeof memoryBucket>
let booking: { bookingId: string; accessCode: string; pilgrims: { id: string; resident: boolean }[] }
const upload = (overrides: Partial<Parameters<typeof saveDocument>[2]> = {}, at = NOW) =>
  saveDocument(db, store.bucket, { bookingId: booking.bookingId, accessCode: booking.accessCode, pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: JPEG, ...overrides }, at)

beforeEach(async () => {
  db = createDb(await migratedD1())
  store = memoryBucket()
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سعيد', resident: false, qid: undefined, passport_no: passportNo(1), relation: 'أب' })] }), NOW)
  if (!r.ok) throw new Error(r.error)
  booking = r
})

describe('createBooking result', () => {
  test('lists the pilgrims so their documents can be attached', () => {
    expect(booking.pilgrims.map((p) => p.resident)).toEqual([true, false])
  })
})

describe('sniffType', () => {
  test('recognises pictures and PDFs by their first bytes, whatever they are called', () => {
    expect(sniffType(JPEG)).toBe('image/jpeg')
    expect(sniffType(PNG)).toBe('image/png')
    expect(sniffType(PDF)).toBe('application/pdf')
    expect(sniffType(HTML)).toBeNull()
  })
})

describe('requiredKinds', () => {
  test('a resident also needs the residence permit, a visitor does not', () => {
    expect(requiredKinds(true)).toEqual(['passport', 'residence', 'photo'])
    expect(requiredKinds(false)).toEqual(['passport', 'photo'])
  })
})

describe('saveDocument', () => {
  test('stores the file privately and records it against the pilgrim', async () => {
    expect(await upload()).toMatchObject({ ok: true })
    expect(store.objects.size).toBe(1)
    const [key, object] = [...store.objects.entries()][0]
    expect(key).toContain(booking.bookingId)
    expect(object.type).toBe('image/jpeg')
    expect(await db.first('SELECT pilgrim_id, kind, status FROM documents')).toEqual({ pilgrim_id: booking.pilgrims[0].id, kind: 'passport', status: 'uploaded' })
  })
  test('a second upload replaces the first in the record but keeps the old file, so a database restore still finds it', async () => {
    await upload()
    const firstKey = [...store.objects.keys()][0]
    expect(await upload({ bytes: PNG })).toMatchObject({ ok: true })
    expect(store.objects.size).toBe(2)
    expect(store.objects.has(firstKey)).toBe(true)
    expect(await db.first(`SELECT detail FROM audit_log WHERE action = 'file.retired'`)).toEqual({ detail: JSON.stringify({ key: firstKey }) })
    expect(await db.first('SELECT COUNT(*) AS n FROM documents')).toEqual({ n: 1 })
  })
  test('a wrong access code is refused and five of them lock uploads for fifteen minutes', async () => {
    for (let i = 0; i < 4; i++) expect(await upload({ accessCode: '000000' })).toEqual({ ok: false, error: 'wrong_code' })
    expect(await upload({ accessCode: '000000' })).toEqual({ ok: false, error: 'locked' })
    expect(await upload()).toEqual({ ok: false, error: 'locked' })
    expect(await upload({}, new Date(NOW.getTime() + 16 * 60_000))).toMatchObject({ ok: true })
    expect(store.objects.size).toBe(1)
  })
  test('a pilgrim from another booking cannot be written to', async () => {
    const other = await createBooking(db, registration({ lead: person({ passport_no: passportNo(9) }) }), NOW)
    if (!other.ok) throw new Error('other')
    expect(await upload({ pilgrimId: other.pilgrims[0].id })).toEqual({ ok: false, error: 'not_found' })
  })
  test('a file that is not a picture or PDF, an empty one, or one too large is refused', async () => {
    expect(await upload({ bytes: HTML })).toEqual({ ok: false, error: 'bad_file' })
    expect(await upload({ bytes: new Uint8Array(0) })).toEqual({ ok: false, error: 'bad_file' })
    const big = new Uint8Array(MAX_DOCUMENT_BYTES + 1); big.set(JPEG)
    expect(await upload({ bytes: big })).toEqual({ ok: false, error: 'too_large' })
    expect(await upload({ kind: 'selfie' as never })).toEqual({ ok: false, error: 'invalid' })
    expect(store.objects.size).toBe(0)
  })
})

describe('documentsFor, loadDocument and reviewDocument', () => {
  test('staff see what each pilgrim has uploaded and can open the file', async () => {
    await upload()
    await upload({ kind: 'photo', bytes: PNG })
    const docs = await documentsFor(db, booking.bookingId)
    expect(docs.map((d) => d.kind).sort()).toEqual(['passport', 'photo'])
    const file = await loadDocument(db, store.bucket, docs[0].id)
    expect(file?.contentType).toMatch(/^image\//)
    expect(await loadDocument(db, store.bucket, 'nope')).toBeNull()
  })
  test('marking a document unclear needs a note, and a new upload resets the review', async () => {
    const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
    if (!admin.ok) throw new Error('admin')
    await upload()
    const [doc] = await documentsFor(db, booking.bookingId)
    expect(await reviewDocument(db, doc.id, 'unclear', admin.id, '')).toEqual({ ok: false, error: 'invalid' })
    expect(await reviewDocument(db, doc.id, 'unclear', admin.id, 'الصورة مقطوعة')).toEqual({ ok: true })
    expect(await db.first('SELECT status, note FROM documents')).toEqual({ status: 'unclear', note: 'الصورة مقطوعة' })
    expect(await db.first("SELECT action FROM audit_log WHERE entity = 'document'")).toEqual({ action: 'document.unclear' })
    await upload({ bytes: PNG })
    expect(await db.first('SELECT status, note FROM documents')).toEqual({ status: 'uploaded', note: null })
    const [again] = await documentsFor(db, booking.bookingId)
    expect(await reviewDocument(db, again.id, 'accepted', admin.id)).toEqual({ ok: true })
  })
})

describe('saveDocumentAsStaff', () => {
  let staffId: string
  beforeEach(async () => {
    const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
    if (!admin.ok) throw new Error('admin')
    staffId = admin.id
  })
  test('staff attach a document a pilgrim sent another way, and it is logged under their name', async () => {
    expect(await saveDocumentAsStaff(db, store.bucket, { pilgrimId: booking.pilgrims[1].id, kind: 'passport', bytes: JPEG }, staffId)).toMatchObject({ ok: true })
    expect(await db.first('SELECT pilgrim_id, kind, status FROM documents')).toEqual({ pilgrim_id: booking.pilgrims[1].id, kind: 'passport', status: 'uploaded' })
    expect(await db.first("SELECT staff_id, action FROM audit_log WHERE entity = 'document'")).toEqual({ staff_id: staffId, action: 'document.uploaded_by_staff' })
    expect(store.objects.size).toBe(1)
  })
  test('it replaces what the pilgrim uploaded', async () => {
    await upload()
    await saveDocumentAsStaff(db, store.bucket, { pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: PNG }, staffId)
    expect(store.objects.size).toBe(2)
    const { r2_key } = (await db.first<{ r2_key: string }>('SELECT r2_key FROM documents'))!
    expect(store.objects.get(r2_key)!.type).toBe('image/png')
  })
  test('a wrong file, an unknown pilgrim or an unknown kind is refused', async () => {
    expect(await saveDocumentAsStaff(db, store.bucket, { pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: HTML }, staffId)).toEqual({ ok: false, error: 'bad_file' })
    expect(await saveDocumentAsStaff(db, store.bucket, { pilgrimId: 'nope', kind: 'passport', bytes: JPEG }, staffId)).toEqual({ ok: false, error: 'not_found' })
    expect(await saveDocumentAsStaff(db, store.bucket, { pilgrimId: booking.pilgrims[0].id, kind: 'x' as never, bytes: JPEG }, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(store.objects.size).toBe(0)
  })
})
