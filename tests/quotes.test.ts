import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { canLeaveQuote, listQuotes, moderateQuote, publicQuotes, quoteOf, saveQuote, withdrawConsent } from '@/lib/quotes'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const BOOKED = new Date('2026-12-05T08:00:00Z')
const BACK = new Date('2026-12-30T08:00:00Z') // seed trip returns 28 Dec
let db: Db
let admin: string
let n = 0

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = a.id
})

const travelled = async (name = 'خالد سعيد الهاجري') => {
  const r = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n), name_ar: name }) }), BOOKED)
  if (!r.ok) throw new Error('booking')
  await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, r.bookingId)
  return r.bookingId
}

describe('pilgrim', () => {
  test('only after the trip, on a paid booking', async () => {
    const id = await travelled()
    expect(await canLeaveQuote(db, id, BOOKED)).toBe(false)
    expect(await canLeaveQuote(db, id, BACK)).toBe(true)
    await db.run(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, id)
    expect(await saveQuote(db, id, { rating: 5, text: 'رائعة', consent: true }, BACK)).toEqual({ ok: false, error: 'not_allowed' })
  })

  test('first name from the booking, words kept as written (spaces tidied), length limited', async () => {
    const id = await travelled()
    expect(await saveQuote(db, id, { rating: 0, text: 'x', consent: true }, BACK)).toEqual({ ok: false, error: 'rating' })
    expect(await saveQuote(db, id, { rating: 5, text: '   ', consent: true }, BACK)).toEqual({ ok: false, error: 'text' })
    expect(await saveQuote(db, id, { rating: 5, text: 'ا'.repeat(281), consent: true }, BACK)).toEqual({ ok: false, error: 'text' })
    expect(await saveQuote(db, id, { rating: 5, text: '  الحافلة   مريحة\n والمشرف معنا ', consent: true }, BACK)).toEqual({ ok: true })
    expect(await quoteOf(db, id)).toMatchObject({ first_name: 'خالد', text: 'الحافلة مريحة والمشرف معنا', status: 'new', consent: 1 })
  })
})

describe('publishing', () => {
  test('needs consent and 4+ stars, and the admin', async () => {
    const good = await travelled()
    const shy = await travelled('سعيد محمود')
    const low = await travelled('عمر يوسف')
    await saveQuote(db, good, { rating: 5, text: 'رحلة مباركة', consent: true }, BACK)
    await saveQuote(db, shy, { rating: 5, text: 'ممتازة', consent: false }, BACK)
    await saveQuote(db, low, { rating: 3, text: 'تأخرنا في المنفذ', consent: true }, BACK)
    const byBooking = async (b: string) => (await quoteOf(db, b))!.id
    expect(await publicQuotes(db)).toEqual([]) // nothing until the admin publishes
    expect(await moderateQuote(db, await byBooking(shy), true, admin, BACK)).toEqual({ ok: false, error: 'no_consent' })
    expect(await moderateQuote(db, await byBooking(low), true, admin, BACK)).toEqual({ ok: false, error: 'low_rating' })
    expect(await moderateQuote(db, await byBooking(good), true, admin, BACK)).toEqual({ ok: true })
    expect(await publicQuotes(db)).toEqual([expect.objectContaining({ first_name: 'خالد', text: 'رحلة مباركة', month: 'ديسمبر' })])
    expect((await listQuotes(db)).map((q) => q.status)).toEqual(['new', 'new', 'published'])
  })

  test('withdrawing consent takes it down at once; editing sends it back for review', async () => {
    const id = await travelled()
    await saveQuote(db, id, { rating: 5, text: 'رحلة مباركة', consent: true }, BACK)
    const q = (await quoteOf(db, id))!
    await moderateQuote(db, q.id, true, admin, BACK)
    expect(await publicQuotes(db)).toHaveLength(1)
    expect(await withdrawConsent(db, id, BACK)).toBe(true)
    expect(await publicQuotes(db)).toHaveLength(0)

    await saveQuote(db, id, { rating: 5, text: 'رحلة مباركة', consent: true }, BACK) // consent again, same words: stays published
    expect(await publicQuotes(db)).toHaveLength(1)
    await saveQuote(db, id, { rating: 5, text: 'رحلة مباركة جدًا', consent: true }, BACK) // new words: back to review
    expect(await quoteOf(db, id)).toMatchObject({ status: 'new', published_at: null })
    expect(await publicQuotes(db)).toHaveLength(0)
  })

  test('hiding works whatever the state', async () => {
    const id = await travelled()
    await saveQuote(db, id, { rating: 2, text: 'متوسطة', consent: false }, BACK)
    expect(await moderateQuote(db, (await quoteOf(db, id))!.id, false, admin, BACK)).toEqual({ ok: true })
    expect(await quoteOf(db, id)).toMatchObject({ status: 'hidden' })
  })
})

describe('«قالوا عنّا» ad', async () => {
  const { adAngles, adFacts, captionFor } = await import('@/lib/ads')
  const base = {
    trip: { id: 't1', name: 'رحلة رجب', depart_date: '2027-01-20', return_date: '2027-01-28', register_until: '2027-01-12', visits_madinah: true, price_no_visa: 600, price_with_visa: 1050, hotel: 'الرابح' },
    seatsLeft: 40, seatsTotal: 98, today: '2026-12-10', phone: '+974 3029 8715', site: 'https://sirajumrah.com',
  }
  test('the words go on the image and into the caption exactly as written', () => {
    const quote = { text: 'الحافلة مريحة والمشرف معنا خطوة بخطوة.', name: 'خالد', month: 'ديسمبر' }
    expect(adFacts({ ...base, quote }, 'ar').quote).toEqual({ text: quote.text, by: 'خالد · معتمر في رحلة ديسمبر' })
    const ad = captionFor(adAngles({ ...base, quote }), 'quote', quote)
    expect(ad.whatsapp.startsWith(`«${quote.text}»`)).toBe(true)
    expect(adFacts(base, 'ar').quote).toBeNull()
  })
})
