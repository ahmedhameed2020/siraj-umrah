import { beforeEach, describe, expect, test } from 'vitest'
import {
  addCustomer, campaignQueue, cellDate, contactPhone, countSegments, createCampaign, getCustomer, importContacts,
  listCustomers, personalise, pickCustomers, recordSend, setDailyCap, updateCustomer,
} from '@/lib/customers'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-05T08:00:00Z')
const DURING = '2026-12-09'
const AFTER = '2027-01-05'
let db: Db
let staffId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  staffId = a.id
})

const book = async (phone: string, n = 1) => {
  const b = await createBooking(db, registration({ lead: person({ passport_no: passportNo(n), phone }) }), NOW)
  if (!b.ok) throw new Error('booking')
  return b
}

describe('phones and dates from files', () => {
  test('one number however it is written', () => {
    expect(contactPhone('5512 3456')).toBe('+97455123456')
    expect(contactPhone('+974 5512-3456')).toBe('+97455123456')
    expect(contactPhone('0097455123456')).toBe('+97455123456')
    expect(contactPhone('٥٥١٢٣٤٥٦')).toBe('+97455123456')
    expect(contactPhone('+20 100 123 4567')).toBe('+201001234567')
    expect(contactPhone('12345')).toBeNull()
    expect(contactPhone('')).toBeNull()
  })
  test('dates as the Gulf writes them', () => {
    expect(cellDate('2026-12-01 10:30')).toBe('2026-12-01T07:30:00.000Z')
    expect(cellDate('01/12/2026')).toBe('2026-12-01T09:00:00.000Z')
    expect(cellDate('yesterday')).toBeNull()
  })
})

describe('import', () => {
  test('adds new numbers, merges repeats, rejects short ones, and a dry run writes nothing', async () => {
    const rows = [
      { phone: '55123456', name: 'أبو خالد', label: 'مهم', last_message: '2026-12-01' },
      { phone: '+974 5512 3456', note: 'يسأل عن رجب' },
      { phone: '123' },
      { phone: '33010000' },
    ]
    const dry = await importContacts(db, rows, staffId, { dryRun: true })
    expect(dry).toMatchObject({ added: 2, updated: 0, rejected: [{ row: 3 }] })
    expect(await db.first('SELECT COUNT(*) AS n FROM contacts')).toEqual({ n: 0 })
    await importContacts(db, rows, staffId)
    const c = await db.first<{ name: string; label: string; note: string }>(`SELECT name, label, note FROM contacts WHERE phone = '+97455123456'`)
    expect(c).toEqual({ name: 'أبو خالد', label: 'مهم', note: 'يسأل عن رجب' })
  })

  test('a later file updates name and last message but never the note staff wrote or a name they typed', async () => {
    await importContacts(db, [{ phone: '55123456', name: 'أبو خالد', note: 'من الملف' }], staffId)
    const c = await db.first<{ id: string }>('SELECT id FROM contacts')
    await updateCustomer(db, c!.id, { name: 'خالد المري', note: 'ملاحظتي', doNotContact: false }, staffId)
    const r = await importContacts(db, [{ phone: '55123456', name: 'اسم آخر', note: 'ملاحظة جديدة', last_message: '2026-12-08' }], staffId)
    expect(r).toMatchObject({ added: 0, updated: 1 })
    expect(await db.first(`SELECT name, note, last_message_at FROM contacts`)).toEqual({ name: 'خالد المري', note: 'ملاحظتي', last_message_at: '2026-12-08T09:00:00.000Z' })
    expect((await importContacts(db, [{ phone: '55123456', name: 'اسم آخر' }], staffId)).unchanged).toBe(1)
  })
})

describe('status from bookings', () => {
  test('upcoming, then past once the trip is back and paid; asked; new', async () => {
    const b = await book('+97455500147')
    await importContacts(db, [{ phone: '55500147' }, { phone: '55123456', last_message: '2026-12-01' }, { phone: '33010000' }], staffId)
    const during = await listCustomers(db, DURING)
    const seg = (all: typeof during, p: string) => all.find((c) => c.phone === p)!.segment
    expect(seg(during, '+97455500147')).toBe('upcoming')
    expect(seg(during, '+97455123456')).toBe('asked')
    expect(seg(during, '+97433010000')).toBe('new')
    expect(during.filter((c) => c.phone === '+97455500147')).toHaveLength(1)

    expect(seg(await listCustomers(db, AFTER), '+97455500147')).toBe('asked') // never paid: not a past customer
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, b.bookingId)
    const after = await listCustomers(db, AFTER)
    expect(seg(after, '+97455500147')).toBe('past')
    expect(countSegments(after)).toEqual({ all: 3, asked: 1, past: 1, upcoming: 0, new: 1 })
  })

  test('a booking phone that was never imported shows up by itself, named from the booking', async () => {
    await book('+97455500999')
    const all = await listCustomers(db, DURING)
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ source: 'booking', segment: 'upcoming', name: expect.any(String) })
    expect(await listCustomers(db, DURING)).toHaveLength(1)
  })

  test('the customer page lists bookings without amounts', async () => {
    const b = await book('+97455500147')
    await db.run('UPDATE bookings SET amount = 2500 WHERE id = ?', b.bookingId)
    const id = (await listCustomers(db, DURING))[0].id
    const c = await getCustomer(db, id, DURING)
    expect(c!.bookings).toHaveLength(1)
    expect(JSON.stringify(c)).not.toContain('2500')
  })
})

describe('search', () => {
  test('by name or part of the number, and «لا تراسلني» leaves the send lists', async () => {
    await importContacts(db, [{ phone: '55123456', name: 'أبو خالد' }, { phone: '33010000', name: 'يوسف' }], staffId)
    const all = await listCustomers(db, DURING)
    expect(pickCustomers(all, { q: 'خالد' }).map((c) => c.name)).toEqual(['أبو خالد'])
    expect(pickCustomers(all, { q: '3010' }).map((c) => c.name)).toEqual(['يوسف'])
    await updateCustomer(db, all.find((c) => c.name === 'يوسف')!.id, { name: 'يوسف', note: '', doNotContact: true }, staffId)
    expect(pickCustomers(await listCustomers(db, DURING), { includeBlocked: false }).map((c) => c.name)).toEqual(['أبو خالد'])
  })
  test('adding by hand opens the existing customer when the number is known', async () => {
    const a = await addCustomer(db, { phone: '55123456', name: 'أبو خالد' }, staffId)
    const b = await addCustomer(db, { phone: '+974 5512 3456', name: 'غيره' }, staffId)
    expect(a.ok && b.ok && a.id === b.id).toBe(true)
    expect(await addCustomer(db, { phone: '12', name: 'x' }, staffId)).toEqual({ ok: false, error: 'phone' })
  })
})

describe('sending a trip ad', () => {
  test('goes through the list once, skips, resumes, and stops at the daily limit', async () => {
    await importContacts(db, [1, 2, 3].map((i) => ({ phone: `5510000${i}`, name: `عميل ${i}`, last_message: `2026-12-0${i}` })), staffId)
    const k = await createCampaign(db, { name: 'رحلة ديسمبر', segment: 'asked', message: 'السلام عليكم {الاسم}، رحلة قادمة.' }, staffId)
    if (!k.ok) throw new Error('campaign')
    await setDailyCap(db, 1)
    let q = (await campaignQueue(db, k.id, DURING))!
    expect(q).toMatchObject({ left: 3, todayLeft: 1 })
    expect(q.next!.name).toBe('عميل 3')
    expect(await recordSend(db, k.id, q.next!.id, 'sent', staffId, DURING)).toEqual({ ok: true })
    expect(await recordSend(db, k.id, q.next!.id, 'sent', staffId, DURING)).toEqual({ ok: false, error: 'cap' })
    q = (await campaignQueue(db, k.id, DURING))!
    expect(q).toMatchObject({ left: 2, sent: 1, todayLeft: 0 })
    expect(await recordSend(db, k.id, q.next!.id, 'skipped', staffId, DURING)).toEqual({ ok: true })
    expect(await recordSend(db, k.id, q.next!.id, 'skipped', staffId, DURING)).toEqual({ ok: false, error: 'done' })
    q = (await campaignQueue(db, k.id, '2026-12-10'))!
    expect(q).toMatchObject({ left: 1, todayLeft: 1, sent: 1, skipped: 1 })
  })

  test('refuses a number marked «لا تراسلني» and personalises the text', async () => {
    const a = await addCustomer(db, { phone: '55123456', name: 'أبو خالد المري' }, staffId)
    if (!a.ok) throw new Error('add')
    await updateCustomer(db, a.id, { name: 'أبو خالد المري', note: '', doNotContact: true }, staffId)
    const k = await createCampaign(db, { name: 'x', segment: 'all', message: 'hi' }, staffId)
    if (!k.ok) throw new Error('campaign')
    expect(await recordSend(db, k.id, a.id, 'sent', staffId, DURING)).toEqual({ ok: false, error: 'blocked' })
    expect(personalise('السلام عليكم {الاسم}،', 'أبو خالد المري')).toBe('السلام عليكم أبو خالد،')
    expect(personalise('السلام عليكم {الاسم}،', null)).toBe('السلام عليكم،')
  })

  test('rejects a campaign without a name, text or a real list', async () => {
    expect(await createCampaign(db, { name: '', segment: 'all', message: 'x' }, staffId)).toEqual({ ok: false, error: 'name' })
    expect(await createCampaign(db, { name: 'x', segment: 'vip', message: 'x' }, staffId)).toEqual({ ok: false, error: 'segment' })
    expect(await setDailyCap(db, 0)).toBe(false)
  })
})
