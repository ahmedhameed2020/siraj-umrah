import { beforeEach, describe, expect, test } from 'vitest'
import { redeemToken, startConnector } from '@/lib/connector'
import { createDb, type Db } from '@/lib/db'
import { features, setFeature } from '@/lib/features'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import { getSettings } from '@/lib/trips'
import { prepareApplications } from '@/lib/visaApps'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
const KEY = 'feature-test-key'

describe('the visa centre switch', () => {
  test('is off until the owner turns it on', () => {
    expect(features({})).toEqual({ visaCentre: false, connector: false })
    expect(features({ visa_centre_enabled: '1' })).toEqual({ visaCentre: true, connector: false })
  })
  test('the connector needs the visa centre on as well as its own switch', () => {
    expect(features({ connector_enabled: '1' })).toEqual({ visaCentre: false, connector: false })
    expect(features({ visa_centre_enabled: '1', connector_enabled: '1' })).toEqual({ visaCentre: true, connector: true })
  })
})

describe('changing the switch', () => {
  let db: Db
  let admin: StaffMember
  beforeEach(async () => {
    db = createDb(await migratedD1())
    const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
    if (!a.ok) throw new Error('admin')
    admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  })
  test('only the owner may turn the visa centre on or off, and it is logged', async () => {
    const clerk: StaffMember = { id: 'c', name: 'موظف', role: 'booking', must_change: 0 }
    expect(await setFeature(db, 'visa_centre_enabled', true, clerk)).toEqual({ ok: false, error: 'forbidden' })
    expect(await setFeature(db, 'visa_centre_enabled', true, admin)).toEqual({ ok: true })
    expect(features(await getSettings(db)).visaCentre).toBe(true)
    expect(await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'feature'`)).toEqual({ n: 1 })
    expect(await setFeature(db, 'visa_centre_enabled', false, admin)).toEqual({ ok: true })
    expect(features(await getSettings(db)).visaCentre).toBe(false)
  })
  test('the connector switch cannot be turned on from the app', async () => {
    expect(await setFeature(db, 'connector_enabled' as 'visa_centre_enabled', true, admin)).toEqual({ ok: false, error: 'invalid' })
  })
})

describe('the connector refuses while switched off', () => {
  let db: Db
  let admin: StaffMember
  let appId: string
  beforeEach(async () => {
    db = createDb(await migratedD1())
    const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
    if (!a.ok) throw new Error('admin')
    admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    for (const kind of ['passport', 'residence', 'photo']) await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), r.pilgrims[0].id, kind)
    const p = await prepareApplications(db, TRIP_ID, [r.pilgrims[0].id], admin, {}, NOW)
    if (!p.ok) throw new Error('prepare')
    appId = p.created[0]
  })
  test('no tokens are given out', async () => {
    expect(await startConnector(db, KEY, admin, appId, NOW)).toEqual({ ok: false, error: 'disabled' })
  })
  test('a token given out before the switch went off stops working', async () => {
    await db.run(`INSERT OR REPLACE INTO settings (key, value) VALUES ('visa_centre_enabled', '1'), ('connector_enabled', '1')`)
    const s = await startConnector(db, KEY, admin, appId, NOW)
    if (!s.ok) throw new Error('start')
    await db.run(`UPDATE settings SET value = '0' WHERE key = 'connector_enabled'`)
    expect(await redeemToken(db, KEY, s.fill, 'fill', NOW)).toEqual({ ok: false, error: 'disabled' })
  })
})
