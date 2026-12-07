import { beforeEach, describe, expect, test } from 'vitest'
import { connectorPayload, redeemToken, revokeTokensFor, startConnector } from '@/lib/connector'
import { createDb, type Db } from '@/lib/db'
import { setPermissions } from '@/lib/permissions'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import { prepareApplications } from '@/lib/visaApps'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
const at = (min: number) => new Date(NOW.getTime() + min * 60_000)
const KEY = 'connector-test-key-not-the-session-key'
let db: Db
let admin: StaffMember
let clerk: StaffMember
let appId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  await db.run(`INSERT INTO staff (id, email, name, role, pass_hash, pass_salt) VALUES ('clerk', 'c@example.com', 'موظف تأشيرات', 'supervisor', 'h', 'salt-salt-salt')`)
  clerk = { id: 'clerk', name: 'موظف تأشيرات', role: 'supervisor', must_change: 0 }
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  for (const kind of ['passport', 'residence', 'photo']) await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), r.pilgrims[0].id, kind)
  const p = await prepareApplications(db, TRIP_ID, [r.pilgrims[0].id], admin, {}, NOW)
  if (!p.ok) throw new Error('prepare')
  appId = p.created[0]
  await db.run(`INSERT OR REPLACE INTO settings (key, value) VALUES ('visa_centre_enabled', '1'), ('connector_enabled', '1')`)
})

describe('starting the connector on an application', () => {
  test('needs the right to submit', async () => {
    expect(await startConnector(db, KEY, clerk, appId, NOW)).toEqual({ ok: false, error: 'forbidden' })
    await setPermissions(db, clerk.id, ['visa.submit'], admin)
    const s = await startConnector(db, KEY, clerk, appId, NOW)
    expect(s).toMatchObject({ ok: true, expiresAt: at(5).toISOString() })
  })

  test('claims the application, so nobody else submits it meanwhile', async () => {
    const s = await startConnector(db, KEY, admin, appId, NOW)
    if (!s.ok) throw new Error(s.error)
    await setPermissions(db, clerk.id, ['visa.submit'], admin)
    expect(await startConnector(db, KEY, clerk, appId, NOW)).toEqual({ ok: false, error: 'locked' })
  })
})

describe('tokens', () => {
  async function tokens() {
    const s = await startConnector(db, KEY, admin, appId, NOW)
    if (!s.ok) throw new Error(s.error)
    return s
  }

  test('the fill token gives the few fields the form needs, once', async () => {
    const t = await tokens()
    const first = await redeemToken(db, KEY, t.fill, 'fill', at(1))
    if (!first.ok) throw new Error(first.error)
    const payload = await connectorPayload(db, first.applicationId)
    expect(Object.keys(payload!).sort()).toEqual(['application', 'person'])
    expect(Object.keys(payload!.person).sort()).toEqual(['birth_date', 'gender', 'name_en', 'nationality', 'nationality_iso3', 'passport_expiry', 'passport_no'])
    expect(JSON.stringify(payload)).not.toMatch(/97455500147|28481800123/)
    expect(await redeemToken(db, KEY, t.fill, 'fill', at(1))).toEqual({ ok: false, error: 'used' })
  })

  test('a token works only for its own operation, within five minutes, and with this key', async () => {
    const t = await tokens()
    expect(await redeemToken(db, KEY, t.fill, 'result', at(1))).toEqual({ ok: false, error: 'invalid' })
    expect(await redeemToken(db, KEY, t.result, 'result', at(6))).toEqual({ ok: false, error: 'expired' })
    expect(await redeemToken(db, 'another-key', t.fill, 'fill', at(1))).toEqual({ ok: false, error: 'invalid' })
    const [body, sig] = t.fill.split('.')
    expect(await redeemToken(db, KEY, `${body}x.${sig}`, 'fill', at(1))).toEqual({ ok: false, error: 'invalid' })
  })

  test('signing out, being deactivated or losing the right stops the tokens', async () => {
    let t = await tokens()
    await revokeTokensFor(db, admin.id, NOW)
    expect(await redeemToken(db, KEY, t.fill, 'fill', at(1))).toEqual({ ok: false, error: 'revoked' })

    await setPermissions(db, clerk.id, ['visa.submit'], admin)
    await db.run(`UPDATE visa_applications SET status = 'queued', lock_by = NULL, lock_until = NULL, version = version + 1 WHERE id = ?`, appId)
    const c = await startConnector(db, KEY, clerk, appId, NOW)
    if (!c.ok) throw new Error(c.error)
    await setPermissions(db, clerk.id, [], admin)
    expect(await redeemToken(db, KEY, c.fill, 'fill', at(1))).toEqual({ ok: false, error: 'forbidden' })
    await setPermissions(db, clerk.id, ['visa.submit'], admin)
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', clerk.id)
    expect(await redeemToken(db, KEY, c.result, 'result', at(1))).toEqual({ ok: false, error: 'forbidden' })
  })

  test('two uses of the same token at once: only one gets through', async () => {
    const t = await tokens()
    const both = await Promise.all([redeemToken(db, KEY, t.result, 'result', at(1)), redeemToken(db, KEY, t.result, 'result', at(1))])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
  })
})

describe('a result after the claim ran out', () => {
  test('is accepted as evidence only: the application stays unclear', async () => {
    const s = await startConnector(db, KEY, admin, appId, NOW)
    if (!s.ok) throw new Error(s.error)
    const { sweepStale, recordSubmission } = await import('@/lib/visaApps')
    await sweepStale(db, at(11))
    const r = await redeemToken(db, KEY, s.result, 'result', at(4))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(await recordSubmission(db, r.applicationId, { outcome: 'submitted', reference: 'X' }, r.staff, 'connector', at(12))).toEqual({ ok: false, error: 'uncertain' })
    expect((await db.first<{ status: string }>('SELECT status FROM visa_applications WHERE id = ?', appId))!.status).toBe('uncertain')
  })
})
