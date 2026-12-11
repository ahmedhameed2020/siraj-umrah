/**
 * The public site in three languages (ADR-011): validation codes, registration errors in the booking's language,
 * gate keys in «تُهت؟», push texts by bookings.lang, and the light markup of dictionary strings.
 */
import { beforeEach, describe, expect, test } from 'vitest'
import { Fragment, createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { rich } from '@/components/Rich'
import { DICTS } from '@/i18n/dict'
import { createDb, type Db } from '@/lib/db'
import { GATES, GATE_NAMES, gateName, openAlerts, reportLost, setGate, supervisorText } from '@/lib/lost'
import { PUSH_TEMPLATES, pushRecipients, saveSubscription, templateText } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { RELATIONS, relationKey } from '@/lib/relations'
import { busChangeText, nightBeforeText, reviewAskText } from '@/lib/tripDay'
import { arabicError, cleanPerson, personErrors, personIssues, registrationIssues } from '@/lib/validation'
import { migratedD1 } from './helpers/d1'
import { person, registration } from './helpers/fixtures'

const TODAY = '2026-12-01'
const html = (node: ReactNode) => renderToStaticMarkup(createElement(Fragment, null, node))

describe('validation codes', () => {
  test('a person’s problems are codes; personErrors keeps the Arabic for staff', () => {
    const p = cleanPerson(person({ name_en: 'محمد', passport_no: '!', qid: '123', phone: '+9745' }))
    expect(personIssues(p, true, TODAY)).toEqual({ name_en: 'nameEnLatin', passport_no: 'passportNo', qid: 'qidDigits', phone: 'phoneIncomplete' })
    expect(personErrors(p, true, TODAY)).toMatchObject({ name_en: 'اكتب الاسم بالحروف الإنجليزية كما في الجواز', qid: 'رقم البطاقة 11 رقمًا' })
    expect(personIssues(cleanPerson(person({ relation: '' })), false, TODAY)).toMatchObject({ relation: 'required' })
  })

  test('every code has words in every language, and {max} is filled', () => {
    const input = registration({ companions: Array.from({ length: 10 }, () => person()) })
    const issues = registrationIssues(input, [input.lead, ...input.companions].map(cleanPerson), TODAY)
    expect(issues.companions).toBe('maxCompanions')
    expect(issues['companions.0.passport_no']).toBe('passportDuplicate')
    expect(arabicError('maxCompanions')).toBe('أقصى عدد للمرافقين 9. للمجموعات الأكبر اتصل بنا.')
    for (const code of Object.keys(DICTS.ar.site.validation)) {
      for (const l of ['en', 'ur'] as const) expect((DICTS[l].site.validation as Record<string, string>)[code], `${l} ${code}`).toBeTruthy()
    }
  })
})

describe('registration errors in the booking’s language', () => {
  let db: Db
  beforeEach(async () => { db = createDb(await migratedD1()) })

  test('fields come back as words in the language the form was filled in', async () => {
    const bad = registration({ lead: person({ passport_no: '!!' }), acceptedTerms: false })
    const en = await createBooking(db, bad, new Date('2026-12-01T08:00:00Z'), { lang: 'en' })
    expect(en).toMatchObject({ ok: false, error: 'invalid', fields: { passport_no: 'The passport number is not valid', acceptedTerms: 'Tick the declaration to continue' } })
    const ar = await createBooking(db, bad, new Date('2026-12-01T08:00:00Z'))
    expect(ar).toMatchObject({ ok: false, fields: { passport_no: 'رقم الجواز غير صحيح' } })
    const ur = await createBooking(db, registration({ lead: person({ birth_date: '2015-01-01' }) }), new Date('2026-12-01T08:00:00Z'), { lang: 'ur' })
    expect(ur).toMatchObject({ ok: false, fields: { birth_date: DICTS.ur.site.validation.leadAdult } })
  })
})

describe('relations', () => {
  test('the booking keeps the Arabic word; each word has a key and a translation', () => {
    expect(relationKey('زوجة')).toBe('wife')
    expect(relationKey('ابن عم')).toBeNull()
    for (const r of RELATIONS) for (const l of ['ar', 'en', 'ur'] as const) expect(DICTS[l].site.register.relations[r.key]).toBeTruthy()
    expect(DICTS.ar.site.register.relations.wife).toBe('زوجة')
  })
})

describe('gate keys («تُهت؟»)', () => {
  let db: Db
  let bookingId: string
  beforeEach(async () => {
    db = createDb(await migratedD1())
    const r = await createBooking(db, registration(), new Date('2026-12-05T08:00:00Z'))
    if (!r.ok) throw new Error('booking')
    bookingId = r.bookingId
    await db.run(`UPDATE trips SET depart_date = '2026-12-18', return_date = '2026-12-23'`)
  })

  test('the key is stored; staff read the Arabic name; every key has words in every language', async () => {
    const now = new Date('2026-12-20T08:00:00Z')
    await reportLost(db, bookingId, {}, now)
    expect(GATES.makkah[0]).toBe('makkah.king_abdulaziz')
    expect(await setGate(db, bookingId, 'makkah.al_fath', now)).toBe(true)
    expect((await db.first<{ gate: string }>('SELECT gate FROM lost_alerts'))!.gate).toBe('makkah.al_fath')
    expect((await openAlerts(db))[0]).toMatchObject({ gate: 'باب الفتح', gate_key: 'makkah.al_fath' })
    // A form still open from before the keys sends the Arabic name: it is stored as its key.
    expect(await setGate(db, bookingId, 'باب جبريل', now)).toBe(true)
    expect((await openAlerts(db))[0]).toMatchObject({ gate: 'باب جبريل', gate_key: 'madinah.jibril' })
    expect(await setGate(db, bookingId, 'makkah.nowhere', now)).toBe(false)
    // Alerts saved before the keys keep showing their Arabic text.
    expect(gateName('باب قديم')).toBe('باب قديم')
    for (const key of Object.keys(GATE_NAMES)) {
      const [city, gate] = key.split('.') as ['makkah' | 'madinah', string]
      for (const l of ['ar', 'en', 'ur'] as const) expect((DICTS[l].lost.gates[city] as Record<string, string>)[gate], `${l} ${key}`).toBeTruthy()
      expect((DICTS.ar.lost.gates[city] as Record<string, string>)[gate]).toBe(GATE_NAMES[key as keyof typeof GATE_NAMES])
    }
  })

  test('the WhatsApp text to the supervisor is Arabic, with the gate’s Arabic name', () => {
    expect(supervisorText({ name: 'Ahmed Khan', number: 'TV-1218-001', gate: 'makkah.al_safa' }, 'https://maps.google.com/?q=1,2'))
      .toBe('السلام عليكم، أنا Ahmed Khan (حجز TV-1218-001)، تُهت عن المجموعة وأحتاج مساعدتك.\nأنا عند باب الصفا.\nموقعي: https://maps.google.com/?q=1,2')
    expect(supervisorText({ name: 'محمد', gate: null }, null)).toBe('السلام عليكم، أنا محمد، تُهت عن المجموعة وأحتاج مساعدتك.')
  })
})

describe('push texts by bookings.lang', () => {
  test('bus change, night before and review ask in each language, with lang for the service worker', () => {
    expect(busChangeText('en', 2, '16:00')).toEqual({ title: 'Coach 2 has a new departure time', body: 'New departure time: 16:00. Details in “My booking”.', url: '/portal', lang: 'en' })
    expect(busChangeText('ar', 2, '')).toMatchObject({ title: 'تغيّر موعد تحرك الحافلة 2', body: 'تغيّر موعد التحرك. التفاصيل في «حجزي».', lang: 'ar' })
    expect(nightBeforeText('ar', { bus_no: 2, seat_no: 14, depart_time: '16:00' }).body).toBe('الحافلة 2، تتحرك 16:00، مقعدك 14. راجع قائمة التجهيز قبل النوم.')
    expect(nightBeforeText('en', { bus_no: 2, seat_no: null, depart_time: '16:00' }).body).toBe('Coach 2, leaves at 16:00. Check the packing list before you sleep.')
    expect(nightBeforeText('ur', { bus_no: null, seat_no: null, depart_time: null })).toMatchObject({ body: DICTS.ur.push.nightBefore.tail, lang: 'ur' })
    expect(reviewAskText('fr')).toMatchObject({ title: 'حمدًا لله على السلامة', lang: 'ar' })
    expect(templateText('miqat', 'ur')).toMatchObject({ title: DICTS.ur.push.miqat.title, url: '/guide/umrah', lang: 'ur' })
    expect(PUSH_TEMPLATES.night_before.title).toBe('رحلتك غدًا بإذن الله')
  })

  test('recipients carry their booking’s language', async () => {
    const db = createDb(await migratedD1())
    const r = await createBooking(db, registration(), new Date('2026-12-05T08:00:00Z'), { lang: 'ur' })
    if (!r.ok) throw new Error('booking')
    const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    const raw = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))).toString('base64url')
    await saveSubscription(db, { endpoint: 'https://fcm.googleapis.com/fcm/send/u', keys: { p256dh: raw, auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url') } }, r.bookingId, new Date())
    const trip = (await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', r.bookingId))!.trip_id
    expect(await pushRecipients(db, trip)).toMatchObject([{ endpoint: 'https://fcm.googleapis.com/fcm/send/u', lang: 'ur' }])
  })
})

describe('rich dictionary strings', () => {
  test('<b> and <bl> become bold (ltr for <bl>); nothing else is markup', () => {
    expect(html(rich('Transfer <b>QAR 100</b> to <bl>12345</bl>.'))).toBe('Transfer <b>QAR 100</b> to <b dir="ltr">12345</b>.')
    expect(html(rich('<i>x</i> & <b>y</b>'))).toBe('&lt;i&gt;x&lt;/i&gt; &amp; <b>y</b>')
  })
})
