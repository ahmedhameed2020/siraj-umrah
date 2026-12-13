import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import type { BucketLike } from '@/lib/env'
import {
  SECTIONS, MAX_LOGO_BYTES, lastChange, licenseWarning, loadLogo, logoUrl, pngSize, removeLogo, saveLogo, saveSection, validateField, type FieldDef,
} from '@/lib/settingsAdmin'
import { createFirstAdmin } from '@/lib/staff'
import { getSettings } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'

/** The first bytes of a PNG: signature and an IHDR chunk with the given size. */
function png(w: number, h: number, extra = 8): Uint8Array {
  const out = new Uint8Array(33 + extra)
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(out.buffer)
  view.setUint32(16, w); view.setUint32(20, h)
  out[24] = 8; out[25] = 6
  return out
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)])

function memoryBucket() {
  const objects = new Map<string, { bytes: ArrayBuffer; type?: string }>()
  const bucket: BucketLike = {
    put: async (key, value, options) => { objects.set(key, { bytes: value, type: options?.httpMetadata?.contentType }) },
    get: async (key) => { const o = objects.get(key); return o ? { body: new Response(o.bytes).body!, httpMetadata: { contentType: o.type } } : null },
    delete: async (key) => { objects.delete(key) },
  }
  return { bucket, objects }
}

const field = (kind: FieldDef['kind'], extra: Partial<FieldDef> = {}): FieldDef => ({ key: 'k', label: 'k', kind, ...extra })

let db: Db
let admin: { id: string; role: 'admin' }
beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, role: 'admin' }
})

describe('the field registry', () => {
  test('every section field is a known kind with an Arabic label, and ltr kinds are marked ltr', () => {
    for (const s of Object.values(SECTIONS)) {
      for (const f of s.fields) {
        expect(f.label).toMatch(/[؀-ۿ]/)
        if (['phone', 'email', 'url', 'iban', 'date'].includes(f.kind)) expect(f.dir).toBe('ltr')
      }
    }
    expect(SECTIONS.payment.fields.map((f) => f.key)).toEqual(['fawran_cr', 'bank_name', 'iban'])
  })
})

describe('validateField', () => {
  test('phones are normalised to the Qatari form, or kept international with a plus', () => {
    const phone = field('phone')
    expect(validateField(phone, '70350263')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '7035 0263')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '+974 7035-0263')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '97470350263')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '0097470350263')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '٧٠٣٥٠٢٦٣')).toEqual({ ok: true, value: '+974 7035 0263' })
    expect(validateField(phone, '+20 100 123 4567')).toEqual({ ok: true, value: '+201001234567' })
    expect(validateField(phone, '+966 53 687 2793')).toEqual({ ok: true, value: '+966 53 687 2793' })
    expect(validateField(phone, '00966536872793')).toEqual({ ok: true, value: '+966 53 687 2793' })
    expect(validateField(phone, '1234')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(phone, '0100 123 4567')).toEqual({ ok: false, error: 'invalid' })
  })

  test('IBAN: spaces stripped, upper case, Qatari shape and checksum', () => {
    const iban = field('iban')
    expect(validateField(iban, 'qa76 qiib 0000 0000 1112 1990 0800 1')).toEqual({ ok: true, value: 'QA76QIIB000000001112199008001' })
    expect(validateField(iban, 'QA77QIIB000000001112199008001')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(iban, 'GB82WEST12345698765432')).toEqual({ ok: false, error: 'invalid' })
  })

  test('links must be https', () => {
    expect(validateField(field('url'), 'https://maps.app.goo.gl/abc')).toEqual({ ok: true, value: 'https://maps.app.goo.gl/abc' })
    expect(validateField(field('url'), 'http://example.com')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(field('url'), 'javascript:alert(1)')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(field('url'), 'example.com')).toEqual({ ok: false, error: 'invalid' })
  })

  test('dates are real calendar days in YYYY-MM-DD', () => {
    expect(validateField(field('date'), '2029-11-15')).toEqual({ ok: true, value: '2029-11-15' })
    expect(validateField(field('date'), '2029-02-30')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(field('date'), '15/11/2029')).toEqual({ ok: false, error: 'invalid' })
  })

  test('email, number, required, length', () => {
    expect(validateField(field('email'), ' Office@Example.com ')).toEqual({ ok: true, value: 'office@example.com' })
    expect(validateField(field('email'), 'office@')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(field('number'), '١٩٢٦٠٣')).toEqual({ ok: true, value: '192603' })
    expect(validateField(field('number'), '19a')).toEqual({ ok: false, error: 'invalid' })
    expect(validateField(field('text', { required: true }), '  ')).toEqual({ ok: false, error: 'required' })
    expect(validateField(field('text'), '')).toEqual({ ok: true, value: '' })
    expect(validateField(field('text'), 'x'.repeat(201))).toEqual({ ok: false, error: 'too_long' })
    expect(validateField(field('textarea'), 'x'.repeat(600)).ok).toBe(true)
    expect(validateField(field('textarea'), 'x'.repeat(601))).toEqual({ ok: false, error: 'too_long' })
    expect(validateField(field('text', { max: 5 }), 'abcdef')).toEqual({ ok: false, error: 'too_long' })
  })
})

describe('saveSection', () => {
  test('only an admin may save', async () => {
    expect(await saveSection(db, 'contact', { phone: '70350263' }, { id: admin.id, role: 'booking' })).toEqual({ ok: false, error: 'forbidden' })
    expect(await saveSection(db, 'contact', { phone: '70350263' }, { id: admin.id, role: 'supervisor' })).toEqual({ ok: false, error: 'forbidden' })
  })

  test('writes only the keys that changed, with one audit row naming them', async () => {
    const before = await getSettings(db)
    const result = await saveSection(db, 'contact', { phone: before.phone, phone_2: '33334444', email: before.email }, admin)
    expect(result).toEqual({ ok: true, changed: ['phone_2'] })
    expect((await getSettings(db)).phone_2).toBe('+974 3333 4444')
    const rows = await db.all<{ action: string; entity_id: string; detail: string }>(`SELECT action, entity_id, detail FROM audit_log WHERE action = 'settings.save'`)
    expect(rows).toEqual([{ action: 'settings.save', entity_id: 'contact', detail: JSON.stringify({ changed: ['phone_2'] }) }])
  })

  test('nothing changed means no write and no audit row', async () => {
    const before = await getSettings(db)
    expect(await saveSection(db, 'contact', { phone: before.phone }, admin)).toEqual({ ok: true, changed: [] })
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'settings.save'`)).toEqual({ n: 0 })
  })

  test('the audit row never holds the IBAN', async () => {
    await db.run(`DELETE FROM settings WHERE key = 'iban'`)
    expect(await saveSection(db, 'payment', { iban: 'qa76 qiib 0000 0000 1112 1990 0800 1', bank_name: 'بنك' }, admin)).toEqual({ ok: true, changed: ['bank_name', 'iban'] })
    expect((await getSettings(db)).iban).toBe('QA76QIIB000000001112199008001')
    const details = (await db.all<{ detail: string }>(`SELECT detail FROM audit_log`)).map((r) => r.detail).join(' ')
    expect(details).toContain('iban')
    expect(details).not.toMatch(/QA\d\d/i)
  })

  test('one invalid field stops the whole save', async () => {
    const before = await getSettings(db)
    expect(await saveSection(db, 'contact', { phone_2: '33334444', map_url: 'http://maps.example.com' }, admin)).toEqual({ ok: false, error: 'invalid', field: 'map_url', code: 'invalid' })
    expect((await getSettings(db)).phone_2).toBe(before.phone_2)
  })

  test('a required field cannot be emptied; an optional one is removed when emptied', async () => {
    expect(await saveSection(db, 'contact', { phone: '' }, admin)).toEqual({ ok: false, error: 'invalid', field: 'phone', code: 'required' })
    expect(await saveSection(db, 'contact', { phone_3: '' }, admin)).toEqual({ ok: true, changed: ['phone_3'] })
    expect((await getSettings(db)).phone_3).toBeUndefined()
    expect(await saveSection(db, 'contact', { phone_3: '' }, admin)).toEqual({ ok: true, changed: [] })
  })

  test('keys outside the section are ignored, and an unknown section is refused', async () => {
    expect(await saveSection(db, 'campaign', { iban: 'x', brand_name_ar: 'حملة النور' }, admin)).toEqual({ ok: true, changed: ['brand_name_ar'] })
    expect((await getSettings(db)).iban).toBe('QA76QIIB000000001112199008001')
    expect(await saveSection(db, 'nope' as 'campaign', {}, admin)).toMatchObject({ ok: false, error: 'invalid' })
  })

  test('lastChange names who saved the section', async () => {
    expect(await lastChange(db, 'contact')).toBeNull()
    await saveSection(db, 'contact', { phone_2: '33334444' }, admin)
    expect(await lastChange(db, 'contact')).toMatchObject({ name: 'أحمد' })
    expect(await lastChange(db, 'payment')).toBeNull()
  })
})

describe('licenseWarning', () => {
  const now = new Date('2026-12-10T08:00:00Z')
  test('warns within 60 days and after expiry, not before', () => {
    expect(licenseWarning({ license_until: '2027-02-08' }, now)).toEqual({ daysLeft: 60 })
    expect(licenseWarning({ license_until: '2027-02-09' }, now)).toBeNull()
    expect(licenseWarning({ license_until: '2026-12-10' }, now)).toEqual({ daysLeft: 0 })
    expect(licenseWarning({ license_until: '2026-12-01' }, now)).toEqual({ daysLeft: -9 })
    expect(licenseWarning({}, now)).toBeNull()
    expect(licenseWarning({ license_until: 'soon' }, now)).toBeNull()
  })
  test('counts days in Qatar time', () => {
    // 22:00 UTC on 9 Dec is already 10 Dec in Doha.
    expect(licenseWarning({ license_until: '2026-12-11' }, new Date('2026-12-09T22:00:00Z'))).toEqual({ daysLeft: 1 })
  })
})

describe('the logo', () => {
  test('pngSize reads the header', () => {
    expect(pngSize(png(512, 640))).toEqual({ w: 512, h: 640 })
    expect(pngSize(JPEG)).toBeNull()
    expect(pngSize(png(512, 512).slice(0, 20))).toBeNull()
  })

  test('refuses what is not a square PNG of at least 512 px, or too large', async () => {
    const { bucket, objects } = memoryBucket()
    expect(await saveLogo(db, bucket, JPEG, admin.id)).toEqual({ ok: false, error: 'bad_file' })
    expect(await saveLogo(db, bucket, png(512, 600), admin.id)).toEqual({ ok: false, error: 'not_square' })
    expect(await saveLogo(db, bucket, png(256, 256), admin.id)).toEqual({ ok: false, error: 'too_small' })
    const big = new Uint8Array(MAX_LOGO_BYTES + 1); big.set(png(1024, 1024))
    expect(await saveLogo(db, bucket, big, admin.id)).toEqual({ ok: false, error: 'too_large' })
    expect(objects.size).toBe(0)
  })

  test('a good logo is stored, served and named in a versioned URL; replacing and removing keep the files', async () => {
    const { bucket, objects } = memoryBucket()
    expect(logoUrl(await getSettings(db))).toBeNull()
    expect(await loadLogo(db, bucket)).toBeNull()

    expect(await saveLogo(db, bucket, png(512, 512), admin.id)).toEqual({ ok: true })
    const key = (await getSettings(db)).logo_key
    expect(key).toMatch(/^brand\/logo-[\w-]+\.png$/)
    expect(objects.has(key)).toBe(true)
    const id = key.match(/logo-([\w-]+)\.png$/)![1]
    expect(logoUrl(await getSettings(db))).toBe(`/brand/logo?v=${id.slice(0, 8)}`)
    const loaded = await loadLogo(db, bucket)
    expect(loaded).toMatchObject({ contentType: 'image/png', etag: `"${id}"` })
    expect(await lastChange(db, 'identity')).toMatchObject({ name: 'أحمد' })

    await saveLogo(db, bucket, png(1024, 1024), admin.id)
    expect((await getSettings(db)).logo_key).not.toBe(key)
    await removeLogo(db, admin.id)
    expect((await getSettings(db)).logo_key).toBeUndefined()
    expect(objects.size).toBe(2)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'file.retired'`)).toEqual({ n: 2 })
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'brand.logo_removed'`)).toEqual({ n: 1 })
    expect(logoUrl(await getSettings(db))).toBeNull()
    await removeLogo(db, admin.id)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'brand.logo_removed'`)).toEqual({ n: 1 })
  })
})
