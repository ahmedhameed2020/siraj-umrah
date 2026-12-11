import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment } from '@/lib/admin'
import { acceptContract, bookingContracts, contract, defaultDetails, detailsFromForm, nights, normalizeDetails, sampleContract, saveTripContract, tripContracts } from '@/lib/contracts'
import { createDb, type Db } from '@/lib/db'
import { verifyPaper } from '@/lib/papers'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { getTrip } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-03T08:00:00Z')
let db: Db
let staff: string
let bookingId: string
let pilgrims: { id: string }[]

const details = (over: Record<string, unknown> = {}) => normalizeDetails({
  go: { date: '2026-12-18', time: 'الرابعة عصرًا', carrier: 'الناقل العربي' }, back: { date: '2026-12-28', time: 'السابعة مساءً', carrier: 'الناقل العربي' },
  vehicle: 'حافلة سوبر جيت 49', tickets: 'سياحية',
  makkah: { hotel: 'الرابح', stars: 'نجمتان', distance: '2000 متر', address: 'حي التيسير', from: '2026-12-19', to: '2026-12-27' }, madinah: null, ...over,
})

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سارة علي', name_en: 'Sara Ali', relation: 'زوجة', gender: 'female', passport_no: 'B7654321', qid: '29081800456', phone: undefined })] }), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId; pilgrims = r.pilgrims
})

describe('trip contract details', () => {
  test('no contract is shown until the owner saves the trip details', async () => {
    expect(await contract(db, bookingId, pilgrims[0].id)).toBeNull()
    expect(await bookingContracts(db, bookingId)).toEqual([])
    expect(await acceptContract(db, bookingId, pilgrims[0].id, null, NOW)).toBe(false)
  })

  test('the form starts from the trip and reads back what was typed', async () => {
    const trip = (await getTrip(db, TRIP_ID))!
    const d = defaultDetails(trip)
    expect(d.go.date).toBe(trip.depart_date)
    expect(d.makkah.hotel).toBe(trip.hotel)
    const form = new Map<string, string>([['go_date', '2026-12-18'], ['go_carrier', ' الناقل العربي '], ['makkah_from', 'not a date'], ['madinah_none', '1'], ['notes', 'x'.repeat(900)]])
    const read = detailsFromForm({ get: (k: string) => form.get(k) ?? null })
    expect(read.go.carrier).toBe('الناقل العربي')
    expect(read.makkah.from).toBe('')
    expect(read.madinah).toBeNull()
    expect(read.notes).toHaveLength(600)
  })

  test('nights between two dates', () => {
    expect(nights('2026-12-19', '2026-12-27')).toBe(8)
    expect(nights('2026-12-27', '2026-12-19')).toBeNull()
    expect(nights('', '2026-12-19')).toBeNull()
  })
})

describe('contracts', () => {
  beforeEach(async () => { expect(await saveTripContract(db, TRIP_ID, details(), staff, NOW)).toBe(true) })

  test('one contract per pilgrim, numbered on the booking, with their own details', async () => {
    const [a, b] = await Promise.all(pilgrims.map((p) => contract(db, bookingId, p.id)))
    expect(a!.number).toMatch(/^SH-1218-\d{3}-1$/)
    expect(b!.number).toBe(`${a!.booking.number}-2`)
    expect(b!.pilgrim.name_ar).toBe('سارة علي')
    expect(b!.pilgrim.qid).toBe('29081800456')
    // No phone of her own: the booking's phone.
    expect(b!.pilgrim.phone).toBe(a!.pilgrim.phone)
    expect(a!.details.makkah.hotel).toBe('الرابح')
    expect(a!.details.madinah).toBeNull()
    expect(a!.paid).toBe('none')
    expect((await bookingContracts(db, bookingId)).map((c) => c.name_ar)).toEqual(['محمد أحمد عبد الله', 'سارة علي'])
  })

  test('paid in full shows as full payment', async () => {
    await recordPayment(db, bookingId, 2050, 'cash', staff, NOW)
    expect((await contract(db, bookingId, pilgrims[0].id))!.paid).toBe('full')
  })

  test('a pilgrim of another booking is never served', async () => {
    const other = await createBooking(db, registration({ lead: person({ passport_no: 'C1111111', qid: '28581800999', phone: '+97455500999' }) }), NOW)
    if (!other.ok) throw new Error('other')
    expect(await contract(db, bookingId, other.pilgrims[0].id)).toBeNull()
    expect(await acceptContract(db, bookingId, other.pilgrims[0].id, null, NOW)).toBe(false)
  })

  test('visa only has no contract', async () => {
    const v = await createBooking(db, registration({ service: 'visa_only', roomType: undefined, lead: person({ passport_no: 'D2222222', qid: '28581800777', phone: '+97455500777' }) }), NOW)
    if (!v.ok) throw new Error('visa')
    expect(await contract(db, v.bookingId, v.pilgrims[0].id)).toBeNull()
    expect(await bookingContracts(db, v.bookingId)).toEqual([])
  })

  test('agreeing keeps the first time, and who on the booking pressed it', async () => {
    expect(await acceptContract(db, bookingId, pilgrims[1].id, pilgrims[0].id, NOW)).toBe(true)
    expect(await acceptContract(db, bookingId, pilgrims[1].id, pilgrims[1].id, new Date('2026-12-05T08:00:00Z'))).toBe(true)
    const c = (await contract(db, bookingId, pilgrims[1].id))!
    expect(c.accepted).toEqual({ at: NOW.toISOString(), by: 'محمد أحمد عبد الله' })
    expect((await contract(db, bookingId, pilgrims[0].id))!.accepted).toBeNull()
    expect((await bookingContracts(db, bookingId)).map((x) => !!x.accepted_at)).toEqual([false, true])
  })

  test('saving again replaces the details for every contract', async () => {
    await saveTripContract(db, TRIP_ID, details({ madinah: { hotel: 'دار الإيمان', from: '2026-12-25', to: '2026-12-27' } }), staff, NOW)
    expect((await contract(db, bookingId, pilgrims[0].id))!.details.madinah?.hotel).toBe('دار الإيمان')
    expect(await saveTripContract(db, 'no-such-trip', details(), staff, NOW)).toBe(false)
  })

  test('the QR says the contract is genuine with a masked name, and cancelled when the booking is', async () => {
    const v = (await verifyPaper(db, 'k', pilgrims[0].id))!
    expect(v.title).toBe('عقد خدمات العمرة')
    expect(v.name).toBe('محمد أ. ع.')
    expect(v.state).toBe('valid')
    await cancelBooking(db, bookingId, staff, 'ظرف')
    expect((await verifyPaper(db, 'k', pilgrims[0].id))!.state).toBe('cancelled')
  })
})

describe('the trip «العقود» page', () => {
  test('lists every pilgrim of the trip with who agreed', async () => {
    await saveTripContract(db, TRIP_ID, details(), staff, NOW)
    await acceptContract(db, bookingId, pilgrims[0].id, pilgrims[0].id, NOW)
    const rows = await tripContracts(db, TRIP_ID)
    expect(rows.map((r) => r.pilgrim_id)).toEqual([pilgrims[0].id, pilgrims[1].id])
    expect(rows[0].accepted_at).toBe(NOW.toISOString())
    expect(rows[1].accepted_at).toBeNull()
    // A companion without a phone is reached on the lead's.
    expect(rows[1].phone).toBe(rows[0].phone)
  })

  test('a cancelled booking drops off the list', async () => {
    await cancelBooking(db, bookingId, staff, 'ظرف')
    expect(await tripContracts(db, TRIP_ID)).toEqual([])
  })

  test('the preview draws typed details before anything is saved', async () => {
    const typed = details({ go: { date: '2026-12-18', time: 'الواحدة ظهرًا' } })
    const c = await contract(db, bookingId, pilgrims[0].id, typed)
    expect(c?.details.go.time).toBe('الواحدة ظهرًا')
    expect(await contract(db, bookingId, pilgrims[0].id)).toBeNull()
    const trip = (await getTrip(db, TRIP_ID))!
    const blank = sampleContract({ id: trip.id, name: trip.name, depart_date: trip.depart_date, return_date: trip.return_date }, typed)
    expect(blank.pilgrim.name_ar).toBe('')
    expect(blank.details.go.time).toBe('الواحدة ظهرًا')
  })
})
