import { describe, expect, test } from 'vitest'
import { splitName, splitPhone, visaFormData } from '@/lib/visaForm'

describe('splitting a name into the portal’s four boxes', () => {
  test('two to four words fill first, father, grandfather and family in order', () => {
    expect(splitName('Mohamed Samir')).toEqual({ first: 'MOHAMED', middle: '', grandfather: '', last: 'SAMIR' })
    expect(splitName('Mohamed Samir Ali')).toEqual({ first: 'MOHAMED', middle: 'SAMIR', grandfather: '', last: 'ALI' })
    expect(splitName('محمد سمير علي حسن')).toEqual({ first: 'محمد', middle: 'سمير', grandfather: 'علي', last: 'حسن' })
  })
  test('longer names keep every word: the extra ones join the grandfather box', () => {
    expect(splitName('Ahmed Mohamed Abdel Hamid Mostafa')).toEqual({ first: 'AHMED', middle: 'MOHAMED', grandfather: 'ABDEL HAMID', last: 'MOSTAFA' })
  })
  test('Arabic compound parts stay together: عبد with the word after it', () => {
    expect(splitName('أحمد عبد الحميد محمد')).toEqual({ first: 'أحمد', middle: 'عبد الحميد', grandfather: '', last: 'محمد' })
  })
  test('one word goes to first and family, which the portal both require', () => {
    expect(splitName('Ahmed')).toEqual({ first: 'AHMED', middle: '', grandfather: '', last: 'AHMED' })
  })
})

describe('the mobile number', () => {
  test('is split into its country code and the rest', () => {
    expect(splitPhone('+97433001122')).toEqual({ code: '974', number: '33001122' })
    expect(splitPhone('+201001234567')).toEqual({ code: '20', number: '1001234567' })
    expect(splitPhone('')).toEqual({ code: '', number: '' })
  })
})

describe('everything the extension fills for one pilgrim', () => {
  const pilgrim = {
    id: 'p1', name_ar: 'محمد سمير علي', name_en: 'Mohamed Samir Ali', nationality: 'مصري', gender: 'male', birth_date: '1988-04-15',
    passport_no: 'b12345678', passport_expiry: '2030-01-01', phone: '+97433001122', qid: '28881800123',
  }
  const details = {
    marital_status: 'married', occupation: 'مهندس', religion: 'muslim', birth_place: 'Cairo', passport_issue_date: '2022-03-01',
    passport_type: 'normal', residence_expiry: '2027-08-01', city: 'الدوحة', address: null, postcode: '00000', po_box: '1234', email: 'p@example.com',
  }
  const trip = { depart_date: '2027-01-10', makkah_hotel: 'فندق المروة' }
  const docs = [{ id: 'd1', kind: 'passport' }, { id: 'd2', kind: 'residence' }, { id: 'd3', kind: 'photo' }]

  test('maps the platform’s data onto the portal’s boxes, with the Saudi address taken from the trip’s Makkah hotel', () => {
    const f = visaFormData(pilgrim, details, trip, docs)
    expect(f).toMatchObject({
      arrival_date: '2027-01-10', residence_country: { ar: 'قطر', en: 'Qatar' }, nationality: { ar: 'مصر', en: 'Egypt' },
      name_en: { first: 'MOHAMED', middle: 'SAMIR', grandfather: '', last: 'ALI' }, name_ar: { first: 'محمد', last: 'علي' },
      phone: { code: '974', number: '33001122' }, email: 'p@example.com', gender: 'male', marital_status: 'married', occupation: 'مهندس',
      birth_date: '1988-04-15', religion: 'muslim', passport_type: 'normal', passport_no: 'B12345678', passport_country: { ar: 'مصر', en: 'Egypt' },
      birth_place: 'Cairo', passport_issue_date: '2022-03-01', passport_expiry: '2030-01-01', residence_id: '28881800123', residence_expiry: '2027-08-01',
      city: 'الدوحة', postcode: '00000', po_box: '1234', saudi_address: 'فندق المروة، مكة المكرمة',
      files: { photo: 'd3', passport: 'd1', residence: 'd2' },
    })
    expect(f.missing).toEqual([])
  })
  test('a visitor without residence lives in their own country, and needs no residence number or residence image', () => {
    const f = visaFormData({ ...pilgrim, qid: null }, details, trip, docs.filter((d) => d.kind !== 'residence'), false)
    expect(f.residence_country).toEqual({ ar: 'مصر', en: 'Egypt' })
    expect(f.resident).toBe(false)
    expect(f.missing).toEqual([])
  })
  test('lists what the portal requires and the platform lacks', () => {
    const f = visaFormData({ ...pilgrim, qid: null, phone: '' }, null, { depart_date: '2027-01-10', makkah_hotel: null }, [])
    expect(f.missing).toEqual(['phone', 'email', 'occupation', 'birth_place', 'residence_id', 'city', 'postcode', 'po_box', 'saudi_address', 'photo', 'passport_file', 'residence_file'])
  })
})

describe('what the extension reads from the platform', async () => {
  const { createDb } = await import('@/lib/db')
  const { createBooking } = await import('@/lib/registration')
  const { createFirstAdmin } = await import('@/lib/staff')
  const { prepareApplications, recordSubmission } = await import('@/lib/visaApps')
  const { extensionBooking, extensionForm, extensionPilgrims, extensionTrips } = await import('@/lib/visaForm')
  const { migratedD1 } = await import('./helpers/d1')
  const { TRIP_ID, registration } = await import('./helpers/fixtures')
  const NOW = new Date('2026-12-07T08:00:00Z')

  test('lists trips and pilgrims still to be typed in, and builds one pilgrim’s form', async () => {
    const db = createDb(await migratedD1())
    const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
    if (!a.ok) throw new Error('admin')
    const admin = { id: a.id, name: 'المدير', role: 'admin' as const, must_change: 0 }
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    const pid = r.pilgrims[0].id
    expect(await extensionTrips(db)).toEqual([])
    for (const kind of ['passport', 'residence', 'photo']) await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, `doc-${kind}`, pid, kind)
    const prep = await prepareApplications(db, TRIP_ID, [pid], admin, {}, NOW)
    if (!prep.ok) throw new Error(prep.error)
    expect((await extensionTrips(db)).map((t) => [t.id, t.waiting])).toEqual([[TRIP_ID, 1]])
    expect((await extensionPilgrims(db, TRIP_ID)).map((p) => p.pilgrim_id)).toEqual([pid])
    const f = await extensionForm(db, pid)
    expect(f?.files).toEqual({ photo: 'doc-photo', passport: 'doc-passport', residence: 'doc-residence' })
    expect(f?.saudi_address).toMatch(/مكة المكرمة$/)
    expect(await extensionForm(db, 'nope')).toBeNull()
    await recordSubmission(db, prep.created[0], { outcome: 'submitted', reference: 'R-1' }, admin, 'manual', NOW)
    expect(await extensionPilgrims(db, TRIP_ID)).toEqual([])
    // A booking number finds its pilgrims whether or not they were prepared in the visa centre.
    const number = (await db.first<{ number: string }>('SELECT number FROM bookings WHERE id = ?', r.bookingId))!.number
    expect((await extensionBooking(db, ` ${number.toLowerCase()} `)).map((p) => p.pilgrim_id)).toEqual([pid])
    expect(await extensionBooking(db, 'SH-0000-000')).toEqual([])
  })
})

describe('checks before filling', () => {
  const p = { id: 'p', name_ar: 'أ ب', name_en: 'A B', nationality: 'مصري', gender: 'male', birth_date: '2010-05-01', passport_no: 'X1', passport_expiry: '2027-03-01', phone: '+97433001122', qid: '1' }
  test('warns of a passport short of six months, a minor, and residence ending before travel', () => {
    const f = visaFormData(p, { residence_expiry: '2026-12-30' }, { depart_date: '2027-01-10', makkah_hotel: 'H' }, [])
    expect(f.warnings).toEqual(['passport_6_months', 'minor', 'residence_expires'])
  })
  test('nothing to warn about', () => {
    const f = visaFormData({ ...p, birth_date: '1980-01-01', passport_expiry: '2030-01-01' }, { residence_expiry: '2028-01-01' }, { depart_date: '2027-01-10', makkah_hotel: 'H' }, [])
    expect(f.warnings).toEqual([])
  })
})

describe('the dashboard and returning pilgrims', async () => {
  const { createDb } = await import('@/lib/db')
  const { createBooking } = await import('@/lib/registration')
  const { createFirstAdmin } = await import('@/lib/staff')
  const { applyVisaStatus } = await import('@/lib/visaApps')
  const { extensionForm, extensionSummary } = await import('@/lib/visaForm')
  const { migratedD1 } = await import('./helpers/d1')
  const { TRIP_ID, registration } = await import('./helpers/fixtures')
  const NOW = new Date('2026-12-07T08:00:00Z')

  test('counts each trip’s visa pilgrims by where they stand, and offers a past visa number for the same passport', async () => {
    const db = createDb(await migratedD1())
    const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
    if (!a.ok) throw new Error('admin')
    const admin = { id: a.id, name: 'المدير', role: 'admin' as const, must_change: 0 }
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    const pid = r.pilgrims[0].id
    const s1 = await extensionSummary(db)
    expect(s1.find((t) => t.id === TRIP_ID)).toMatchObject({ total: 1, none: 1, submitted: 0, issued: 0 })
    expect((await extensionForm(db, pid))?.previous_visa_no).toBeNull()
    await applyVisaStatus(db, [pid], 'applied', admin, {}, NOW)
    await applyVisaStatus(db, [pid], 'issued', admin, { visaNo: '6099911122' }, NOW)
    expect((await extensionSummary(db)).find((t) => t.id === TRIP_ID)).toMatchObject({ total: 1, none: 0, issued: 1 })
    // The same passport on a later booking: the portal can bring back their details from that visa.
    await db.run(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, r.bookingId)
    const r2 = await createBooking(db, registration(), NOW)
    if (!r2.ok) throw new Error('booking 2')
    expect((await extensionForm(db, r2.pilgrims[0].id))?.previous_visa_no).toBe('6099911122')
  })
})

describe('the portal’s name boxes', () => {
  test('no box gets more than 15 letters: a long grandfather part keeps what fits and the rest is flagged', async () => {
    const { splitName } = await import('@/lib/visaForm')
    expect(splitName('Mohamed Sayed Abdelmoneim Mahm Mohamed')).toEqual({ first: 'MOHAMED', middle: 'SAYED', grandfather: 'ABDELMONEIM', last: 'MOHAMED', overflow: 'MAHM' })
    expect(splitName('Mohamed Samir Ali')).not.toHaveProperty('overflow')
  })
  test('an Arabic name written in Latin letters is not typed into the Arabic boxes', () => {
    const p = { id: 'p', name_ar: 'MOHAMED ALI', name_en: 'Mohamed Ali', nationality: 'مصري', gender: 'male', birth_date: '1980-01-01', passport_no: 'X1', passport_expiry: '2030-01-01', phone: '+97433001122', qid: '1' }
    const f = visaFormData(p, null, { depart_date: '2027-01-10', makkah_hotel: 'H' }, [])
    expect(f.name_ar).toEqual({ first: '', middle: '', grandfather: '', last: '' })
    expect(f.warnings).toContain('no_arabic_name')
    const long = visaFormData({ ...p, name_ar: 'محمد علي', name_en: 'Mohamed Sayed Abdelmoneim Mahm Mohamed' }, null, { depart_date: '2027-01-10', makkah_hotel: 'H' }, [])
    expect(long.warnings).toContain('name_too_long')
  })
})
