import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import type { BucketLike } from '@/lib/env'
import { loadSeal, removeSeal, saveSeal } from '@/lib/seal'
import { createFirstAdmin } from '@/lib/staff'
import { getSettings } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const TEXT = new Uint8Array([0x3c, 0x73, 0x76, 0x67])

function memoryBucket() {
  const objects = new Map<string, { bytes: ArrayBuffer; type?: string }>()
  const bucket: BucketLike = {
    put: async (key, value, options) => { objects.set(key, { bytes: value, type: options?.httpMetadata?.contentType }) },
    get: async (key) => { const o = objects.get(key); return o ? { body: new Response(o.bytes).body!, httpMetadata: { contentType: o.type } } : null },
    delete: async (key) => { objects.delete(key) },
  }
  return { bucket, objects }
}

let db: Db
let store: ReturnType<typeof memoryBucket>
let staff: string
beforeEach(async () => {
  db = createDb(await migratedD1()); store = memoryBucket()
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
})

describe('the office signature and stamp', () => {
  test('a picture is kept privately and named in the settings', async () => {
    expect(await saveSeal(db, store.bucket, 'stamp', PNG, staff)).toEqual({ ok: true })
    const key = (await getSettings(db)).seal_stamp
    expect(key).toMatch(/^office\/stamp-[\w-]+\.png$/)
    expect(store.objects.has(key)).toBe(true)
    expect((await loadSeal(db, store.bucket, 'stamp'))!.contentType).toBe('image/png')
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'office.seal'`)).toEqual({ n: 1 })
  })

  test('a new picture replaces the old one, and removing it clears it; the files stay for a restore', async () => {
    await saveSeal(db, store.bucket, 'signature', PNG, staff)
    await saveSeal(db, store.bucket, 'signature', PNG, staff)
    expect(store.objects.size).toBe(2)
    await removeSeal(db, store.bucket, 'signature', staff)
    expect(store.objects.size).toBe(2)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'file.retired'`)).toEqual({ n: 2 })
    expect((await getSettings(db)).seal_signature).toBeUndefined()
    expect(await loadSeal(db, store.bucket, 'signature')).toBeNull()
  })

  test('refuses what is not a picture, or is too large, or an unknown kind', async () => {
    expect(await saveSeal(db, store.bucket, 'stamp', TEXT, staff)).toEqual({ ok: false, error: 'bad_file' })
    const big = new Uint8Array(2 * 1024 * 1024 + 1); big.set(PNG)
    expect(await saveSeal(db, store.bucket, 'stamp', big, staff)).toEqual({ ok: false, error: 'too_large' })
    expect(await saveSeal(db, store.bucket, 'logo' as 'stamp', PNG, staff)).toEqual({ ok: false, error: 'invalid' })
  })
})
