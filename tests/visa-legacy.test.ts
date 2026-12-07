import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { setPermissions } from '@/lib/permissions'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import { applicationsForTrip, applyVisaStatus, prepareApplications } from '@/lib/visaApps'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
let db: Db
let admin: StaffMember, clerk: StaffMember
let pid: string, tripOnly: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  await db.run(`INSERT INTO staff (id, email, name, role, pass_hash, pass_salt) VALUES ('clerk', 'c@example.com', 'موظف حجز', 'booking', 'h', 'salt-salt-salt')`)
  clerk = { id: 'clerk', name: 'موظف حجز', role: 'booking', must_change: 0 }
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  pid = r.pilgrims[0].id
  const t = await createBooking(db, registration({ service: 'trip', lead: person({ passport_no: 'C1112223', qid: '28581800777', phone: '+97455500999' }) }), NOW)
  if (!t.ok) throw new Error('trip')
  tripOnly = t.pilgrims[0].id
})
const status = async (id: string) => (await db.first<{ visa_status: string }>('SELECT visa_status FROM pilgrims WHERE id = ?', id))!.visa_status

describe('the old visa buttons go through the application engine', () => {
  test('«قُدِّمت» needs the right to submit, and records a submitted application', async () => {
    expect(await applyVisaStatus(db, [pid], 'applied', clerk, {}, NOW)).toEqual({ ok: false, error: 'forbidden' })
    expect(await applyVisaStatus(db, [pid], 'applied', admin, {}, NOW)).toEqual({ ok: true, changed: 1, refused: [] })
    expect(await status(pid)).toBe('applied')
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ pilgrim_id: pid, status: 'submitted' })
  })

  test('«صدرت» is refused without a visa number, and without the right to verify', async () => {
    expect(await applyVisaStatus(db, [pid], 'issued', admin, {}, NOW)).toEqual({ ok: false, error: 'visa_no' })
    await setPermissions(db, clerk.id, ['visa.submit'], admin)
    expect(await applyVisaStatus(db, [pid], 'issued', clerk, { visaNo: '6001234567' }, NOW)).toEqual({ ok: false, error: 'forbidden' })
    expect(await status(pid)).toBe('none')
  })

  test('«صدرت» with its number goes submitted then issued, logged as by hand', async () => {
    expect(await applyVisaStatus(db, [pid], 'issued', admin, { visaNo: '6001234567' }, NOW)).toEqual({ ok: true, changed: 1, refused: [] })
    expect(await status(pid)).toBe('issued')
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ status: 'issued', visa_no: '6001234567' })
  })

  test('one visa number cannot be given to several pilgrims at once', async () => {
    const r2 = await createBooking(db, registration({ lead: person({ passport_no: 'D9998887', qid: '28581800888', phone: '+97455500888' }) }), NOW)
    if (!r2.ok) throw new Error('b2')
    expect(await applyVisaStatus(db, [pid, r2.pilgrims[0].id], 'issued', admin, { visaNo: '6001234567' }, NOW)).toEqual({ ok: false, error: 'visa_no' })
  })

  test('«رُفضت» needs the right to verify; «لم تُقدَّم» only takes back what was never sent', async () => {
    await applyVisaStatus(db, [pid], 'applied', admin, {}, NOW)
    expect(await applyVisaStatus(db, [pid], 'none', admin, {}, NOW)).toEqual({ ok: true, changed: 0, refused: [{ pilgrimId: pid, error: 'state' }] })
    expect(await applyVisaStatus(db, [pid], 'rejected', clerk, {}, NOW)).toEqual({ ok: false, error: 'forbidden' })
    expect(await applyVisaStatus(db, [pid], 'rejected', admin, {}, NOW)).toEqual({ ok: true, changed: 1, refused: [] })
    expect(await status(pid)).toBe('rejected')
  })

  test('taking a queued pilgrim back to «لم تُقدَّم» withdraws the application', async () => {
    for (const kind of ['passport', 'residence', 'photo']) await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), pid, kind)
    await prepareApplications(db, TRIP_ID, [pid], admin, {}, NOW)
    expect(await applyVisaStatus(db, [pid], 'none', clerk, {}, NOW)).toEqual({ ok: true, changed: 1, refused: [] })
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ status: 'withdrawn' })
  })

  test('a trip without visa has nothing to set; unknown statuses and ids are refused', async () => {
    expect(await applyVisaStatus(db, [tripOnly], 'applied', admin, {}, NOW)).toEqual({ ok: true, changed: 0, refused: [{ pilgrimId: tripOnly, error: 'no_visa' }] })
    expect(await applyVisaStatus(db, [pid], 'nonsense' as never, admin, {}, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await applyVisaStatus(db, ['nobody'], 'applied', admin, {}, NOW)).toEqual({ ok: true, changed: 0, refused: [{ pilgrimId: 'nobody', error: 'not_found' }] })
  })
})

describe('only the engine writes a visa status', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [] })
  const src = files(join(__dirname, '..', 'src'))

  test('no SQL outside the shared statement touches pilgrims.visa_status', () => {
    const writers = src.filter((f) => /UPDATE\s+pilgrims\s+SET[^`'"]*visa_status/i.test(readFileSync(f, 'utf8')))
    expect(writers.map((f) => f.split('/src/')[1])).toEqual(['lib/pipeline.ts'])
  })

  test('only the application engine uses that statement, and no page or route sets a status directly', () => {
    const users = src.filter((f) => !f.endsWith('lib/pipeline.ts') && /visaStatusStatements|setVisaStatus/.test(readFileSync(f, 'utf8')))
    expect(users.map((f) => f.split('/src/')[1])).toEqual(['lib/visaApps.ts'])
  })
})

describe('staging keeps tests away from real people', () => {
  test('messages, calls, mail and other sites count as outbound; this site does not', async () => {
    const { isOutbound } = await import('@/lib/appEnv')
    const here = 'https://staging.sirajumrah.com/admin'
    for (const h of ['https://wa.me/97455500147', 'tel:+97455500147', 'mailto:a@b.c', 'https://maps.app.goo.gl/x', 'whatsapp://send?phone=1']) expect(isOutbound(h, here)).toBe(true)
    for (const h of ['/admin/visa', 'https://staging.sirajumrah.com/portal', '#papers']) expect(isOutbound(h, here)).toBe(false)
  })
})
