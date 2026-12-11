import { beforeEach, describe, expect, test, vi } from 'vitest'

// A cookie jar standing in for the request's cookies, and a fixed signing secret.
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => { jar.set(name, value) },
    delete: (name: string) => { jar.delete(name) },
  }),
}))
vi.mock('@/lib/env', () => ({ getEnv: async () => ({ SESSION_SECRET: 'test-secret-for-sessions' }) }))

import { createDb, type Db } from '@/lib/db'
import { loginPilgrimId } from '@/lib/portal'
import { createBooking } from '@/lib/registration'
import { getPilgrimBooking, getPilgrimSession, startPilgrimSession } from '@/lib/session'
import { migratedD1 } from './helpers/d1'
import { person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const COMPANION_QID = '28481800777'
let db: Db
let bookingId: string
let companionId: string

beforeEach(async () => {
  jar.clear()
  db = createDb(await migratedD1())
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سعيد', qid: COMPANION_QID, passport_no: 'B7654321', relation: 'أخ' })] }), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  companionId = (await loginPilgrimId(db, bookingId, COMPANION_QID))!
  expect(companionId).toBeTruthy()
})

/** The companion signs in on their own phone with their own ID. */
async function companionSignsIn() {
  jar.clear()
  await startPilgrimSession(db, bookingId, companionId, COMPANION_QID)
  expect(await getPilgrimBooking(db)).toBe(bookingId)
}

describe('a pilgrim session ends with the traveller who opened it', () => {
  test('removing the traveller from the booking signs their phone out', async () => {
    await companionSignsIn()
    await db.run('DELETE FROM pilgrims WHERE id = ?', companionId)
    expect(await getPilgrimBooking(db)).toBeNull()
    expect(await getPilgrimSession(db)).toBeNull()
  })

  test('correcting the ID they signed in with signs their phone out', async () => {
    await companionSignsIn()
    await db.run('UPDATE pilgrims SET qid = ? WHERE id = ?', '28481800778', companionId)
    expect(await getPilgrimBooking(db)).toBeNull()
  })

  test('filling in another detail (their passport) keeps them signed in', async () => {
    await companionSignsIn()
    await db.run('UPDATE pilgrims SET passport_no = ? WHERE id = ?', 'C1111111', companionId)
    expect(await getPilgrimBooking(db)).toBe(bookingId)
  })

  test('a session opened at registration (no traveller named) still works', async () => {
    await startPilgrimSession(db, bookingId)
    expect(await getPilgrimBooking(db)).toBe(bookingId)
  })
})
