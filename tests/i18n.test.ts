import { beforeEach, describe, expect, test, vi } from 'vitest'

// getLocale reads cookies, headers and the signed-in booking: each is a stand-in the tests set.
const req = vi.hoisted(() => ({ cookies: new Map<string, string>(), headers: new Headers(), booking: null as string | null, db: null as unknown }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (req.cookies.has(name) ? { name, value: req.cookies.get(name) } : undefined) }),
  headers: async () => req.headers,
}))
vi.mock('@/lib/env', () => ({ getDb: async () => req.db }))
vi.mock('@/lib/session', () => ({ getPilgrimBooking: async () => req.booking }))

import { DICTS } from '@/i18n/dict'
import { LOCALES, dirOf, intlTag, isLocale, negotiate, resolveLocale, type Locale } from '@/i18n/config'
import { fmtDate, fmtDay, fmtMoney, fmtNumber, fmtRange, fmtTime, relTime } from '@/i18n/format'
import { getLocale } from '@/i18n/locale'
import { getT, trFor } from '@/i18n/server'
import { choosePlural, interpolate, makeT, pluralCategory, type Plural } from '@/i18n/t'
import { createDb, type Db } from '@/lib/db'
import { handleLang, handleLangGet, safeBack, setBookingLang } from '@/lib/lang'
import { DEFAULTS_BY_LANG, MESSAGE_KEYS, PLACEHOLDERS, defaultBody, getTemplate, getTemplates, resetTemplate, saveTemplate } from '@/lib/messages'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/
const PLURAL_CATS = new Set(['zero', 'one', 'two', 'few', 'many', 'other'])

type Node = string | { [k: string]: Node }
const isPlural = (v: Node): v is Plural & Record<string, string> =>
  typeof v === 'object' && typeof v.other === 'string' && Object.keys(v).every((k) => PLURAL_CATS.has(k))

/** Every leaf (string or plural object) by dotted path. */
function leaves(node: Node, prefix = ''): Map<string, string | Plural> {
  const out = new Map<string, string | Plural>()
  for (const [k, v] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string' || isPlural(v)) out.set(path, v as string | Plural)
    else for (const [p, l] of leaves(v, path)) out.set(p, l)
  }
  return out
}
const texts = (leaf: string | Plural) => (typeof leaf === 'string' ? [leaf] : Object.values(leaf) as string[])
const placeholders = (leaf: string | Plural) => [...new Set(texts(leaf).flatMap((s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort()

const byLocale = Object.fromEntries(LOCALES.map((l) => [l, leaves(DICTS[l] as unknown as Node)])) as Record<Locale, Map<string, string | Plural>>

describe('dictionaries', () => {
  test('English and Urdu have exactly the Arabic keys (also checked by tsc)', () => {
    const keys = [...byLocale.ar.keys()].sort()
    expect(keys.length).toBeGreaterThan(50)
    expect([...byLocale.en.keys()].sort()).toEqual(keys)
    expect([...byLocale.ur.keys()].sort()).toEqual(keys)
  })

  test('a plural is a plural in every language, and Arabic gives all six forms', () => {
    for (const [key, leaf] of byLocale.ar) {
      if (typeof leaf === 'string') {
        expect(typeof byLocale.en.get(key), key).toBe('string')
        expect(typeof byLocale.ur.get(key), key).toBe('string')
        continue
      }
      expect(Object.keys(leaf).sort(), key).toEqual([...PLURAL_CATS].sort())
      for (const l of ['en', 'ur'] as const) expect(typeof (byLocale[l].get(key) as Plural).other, `${l} ${key}`).toBe('string')
    }
  })

  test('every translation keeps the same {placeholders}', () => {
    for (const [key, leaf] of byLocale.ar) {
      for (const l of ['en', 'ur'] as const) expect(placeholders(byLocale[l].get(key)!), `${l} ${key}`).toEqual(placeholders(leaf))
    }
  })

  test('no string is empty', () => {
    for (const l of LOCALES) for (const [key, leaf] of byLocale[l]) for (const s of texts(leaf)) expect(s.trim(), `${l} ${key}`).not.toBe('')
  })

  test('English has no Arabic letters', () => {
    const bad = [...byLocale.en].filter(([, leaf]) => texts(leaf).some((s) => ARABIC.test(s))).map(([k]) => k)
    expect(bad).toEqual([])
  })

  test('Urdu is written with Urdu letters (ی ک, not Arabic ي ك)', () => {
    const bad = [...byLocale.ur].filter(([, leaf]) => texts(leaf).some((s) => /[يك]/.test(s))).map(([k]) => k)
    expect(bad).toEqual([])
  })
})

describe('t()', () => {
  test('looks up dotted keys, fills {vars}, and shows a missing key as itself', () => {
    expect(getT('ar')('shell.tabs.wallet')).toBe('حافظتي')
    expect(getT('en')('shell.tabs.wallet')).toBe('Wallet')
    expect(getT('ur')('shell.tabs.wallet')).toBe('والٹ')
    expect(getT('en')('shell.footer.licenseNo', { no: '123' })).toBe('Registration no. 123')
    expect(interpolate('{a} and {b}', { a: 'x' }, 'en')).toBe('x and {b}')
    expect(interpolate('{n} riyals', { n: 12500 }, 'en')).toBe('12,500 riyals')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((getT('en') as (k: string) => string)('nope.missing')).toBe('nope.missing')
    warn.mockRestore()
  })

  test('a slice falls back to its fallback, and has() tells what is there', () => {
    const t = makeT('en', { shell: DICTS.en.shell }, DICTS.ar)
    expect(t('shell.tabs.help')).toBe('Help')
    expect(t('common.brand.short')).toBe('سراج الحرمين')
    expect(t.has('shell.tabs.help')).toBe(true)
    expect(t.has('shell.tabs')).toBe(false)
  })

  test('plurals follow each language’s rules', () => {
    expect([0, 1, 2, 3, 11, 100].map((n) => pluralCategory('ar', n))).toEqual(['zero', 'one', 'two', 'few', 'many', 'other'])
    expect([1, 2, 5].map((n) => pluralCategory('en', n))).toEqual(['one', 'other', 'other'])
    expect([1, 2, 5].map((n) => pluralCategory('ur', n))).toEqual(['one', 'other', 'other'])
    const ar = getT('ar'), en = getT('en'), ur = getT('ur')
    expect([0, 1, 2, 3, 11, 100].map((count) => ar('common.count.people', { count }))).toEqual(['لا أحد', 'فرد واحد', 'فردان', '3 أفراد', '11 فردًا', '100 فرد'])
    expect([1, 2, 1000].map((count) => en('common.count.people', { count }))).toEqual(['1 person', '2 people', '1,000 people'])
    expect([1, 7].map((count) => ur('common.count.days', { count }))).toEqual(['1 دن', '7 دن'])
    // A form the dictionary leaves out falls back to «other»; zero uses its own form when given.
    expect(choosePlural('en', { other: '{count} x' }, 1)).toBe('{count} x')
    expect(en('common.count.people', { count: 0 })).toBe('No one')
  })
})

describe('config', () => {
  test('direction, Intl tags and the locale guard', () => {
    expect(LOCALES.map(dirOf)).toEqual(['rtl', 'ltr', 'rtl'])
    expect(LOCALES.map(intlTag)).toEqual(['ar-QA-u-nu-latn', 'en-GB', 'ur-PK-u-nu-latn'])
    expect(['ar', 'en', 'ur', 'fr', '', null, 1].map(isLocale)).toEqual([true, true, true, false, false, false, false])
  })

  test('Accept-Language picks the best supported language by q-value', () => {
    expect(negotiate('ur-PK,ur;q=0.9,en;q=0.8')).toBe('ur')
    expect(negotiate('fr-FR,fr;q=0.9,en-GB;q=0.8,ar;q=0.7')).toBe('en')
    expect(negotiate('en;q=0.5,ar-QA;q=0.9')).toBe('ar')
    expect(negotiate('de, fr')).toBeNull()
    expect(negotiate('')).toBeNull()
    expect(negotiate('en;q=0')).toBeNull()
  })

  test('precedence: cookie → booking → Accept-Language → Arabic', () => {
    expect(resolveLocale({ cookie: 'en', booking: 'ur', acceptLanguage: 'ar' })).toBe('en')
    expect(resolveLocale({ cookie: 'xx', booking: 'ur', acceptLanguage: 'en' })).toBe('ur')
    expect(resolveLocale({ booking: 'fr', acceptLanguage: 'en-US' })).toBe('en')
    expect(resolveLocale({})).toBe('ar')
  })
})

describe('formatting', () => {
  test('money: ريال / QAR / ریال with grouping', () => {
    expect(fmtMoney('ar', 1250)).toBe('1,250 ريال')
    expect(fmtMoney('en', 1250)).toBe('QAR 1,250')
    expect(fmtMoney('ur', 1250)).toBe('1,250 ریال')
    expect(fmtNumber('ar', 1234567)).toBe('1,234,567')
  })

  test('dates in Qatar time with Latin digits, per language', () => {
    expect(fmtDate('ar', '2026-12-18')).toBe('18 ديسمبر 2026')
    expect(fmtDate('en', '2026-12-18')).toBe('18 December 2026')
    expect(fmtDate('ur', '2026-12-18')).toContain('دسمبر')
    expect(fmtDay('ar', '2026-12-18')).toBe('الجمعة 18 ديسمبر')
    expect(fmtDay('en', '2026-12-18')).toMatch(/^Friday 18 December$/)
    expect(fmtDay('ur', '2026-12-18')).toContain('جمعہ')
    // 22:30 UTC on the 17th is already the 18th in Doha.
    expect(fmtDate('en', '2026-12-17T22:30:00Z')).toBe('18 December 2026')
    expect(fmtTime('en', '2026-12-18T18:30:00Z')).toMatch(/^9:30\s?PM$/i)
    expect(fmtRange('en', '2026-12-18', '2026-12-28')).toMatch(/18\s?–\s?28 December 2026/)
    for (const l of LOCALES) expect(fmtDate(l, '2026-12-18')).toMatch(/18/)
  })

  test('relative time, replacing sinceLabel on pilgrim screens', () => {
    expect(relTime('en', new Date(NOW.getTime() - 3 * 3600_000), NOW)).toBe('3 hours ago')
    expect(relTime('en', new Date(NOW.getTime() - 20_000), NOW)).toBe('now')
    expect(relTime('en', new Date(NOW.getTime() + 2 * 86_400_000), NOW)).toBe('in 2 days')
    expect(relTime('ar', new Date(NOW.getTime() - 3 * 3600_000), NOW)).toContain('3')
    expect(relTime('ur', new Date(NOW.getTime() - 5 * 60_000), NOW)).toContain('5')
  })

  test('trFor bundles locale, direction, t and fmt', () => {
    const tr = trFor('en')
    expect(tr.dir).toBe('ltr')
    expect(tr.fmt.money(5)).toBe('QAR 5')
    expect(tr.t('common.brand.short')).toBe('Siraj Al-Haramain')
  })
})

describe('the language a request gets', () => {
  let db: Db
  let bookingId: string
  beforeEach(async () => {
    db = createDb(await migratedD1())
    const r = await createBooking(db, registration(), NOW, { lang: 'ur' })
    if (!r.ok) throw new Error(r.error)
    bookingId = r.bookingId
    Object.assign(req, { cookies: new Map(), headers: new Headers(), booking: null, db })
  })

  test('cookie first, then the signed-in booking, then Accept-Language, then Arabic', async () => {
    expect(await getLocale()).toBe('ar')
    req.headers = new Headers({ 'accept-language': 'en-GB,en;q=0.9' })
    expect(await getLocale()).toBe('en')
    req.booking = bookingId
    expect(await getLocale()).toBe('ur')
    req.cookies.set('lang', 'en')
    expect(await getLocale()).toBe('en')
    req.cookies.set('lang', 'klingon')
    expect(await getLocale()).toBe('ur')
  })

  test('a database that cannot be reached is not an error: the header decides', async () => {
    req.booking = bookingId
    req.db = { first: async () => { throw new Error('down') } }
    req.headers = new Headers({ 'accept-language': 'en' })
    expect(await getLocale()).toBe('en')
  })
})

describe('bookings and messages remember the language (0038)', () => {
  let db: Db
  beforeEach(async () => { db = createDb(await migratedD1()) })

  test('a booking is Arabic unless registered in another language; only ar/en/ur are allowed', async () => {
    const a = await createBooking(db, registration(), NOW)
    const b = await createBooking(db, registration({ lead: { ...registration().lead, passport_no: 'B7654321', qid: '28481800999' } }), NOW, { lang: 'en' })
    if (!a.ok || !b.ok) throw new Error('booking')
    const lang = async (id: string) => (await db.first<{ lang: string }>('SELECT lang FROM bookings WHERE id = ?', id))!.lang
    expect(await lang(a.bookingId)).toBe('ar')
    expect(await lang(b.bookingId)).toBe('en')
    await setBookingLang(db, a.bookingId, 'ur')
    expect(await lang(a.bookingId)).toBe('ur')
    await expect(db.run("UPDATE bookings SET lang = 'fr' WHERE id = ?", a.bookingId)).rejects.toThrow()
  })

  test('built-in English and Urdu messages keep the Arabic placeholders of the Arabic wording', () => {
    const tokens = (text: string) => [...text.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]).sort()
    for (const lang of ['en', 'ur'] as const) {
      for (const key of MESSAGE_KEYS) {
        const body = DEFAULTS_BY_LANG[lang]?.[key]
        expect(body, `${lang} ${key}`).toBeTruthy()
        expect(tokens(body!), `${lang} ${key}`).toEqual(tokens(defaultBody(key)))
        for (const t of tokens(body!)) expect(PLACEHOLDERS as readonly string[]).toContain(t)
      }
    }
    // Outside the placeholders, English has no Arabic letters.
    for (const key of MESSAGE_KEYS) expect(DEFAULTS_BY_LANG.en![key]!.replace(/\{[^{}]+\}/g, ''), key).not.toMatch(/[\u0600-\u06FF]/)
  })

  test('templates are kept per (key, lang) and fall back to Arabic', async () => {
    const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
    if (!admin.ok) throw new Error('admin')
    const englishDefault = defaultBody('confirm', 'en')
    expect(englishDefault).toMatch(/^Assalamu alaikum \{الاسم\}/)
    // The built-in English wording: English readers get it even after the campaign rewords the Arabic.
    expect(await getTemplate(db, 'confirm', 'en')).toMatchObject({ body: englishDefault, lang: 'en', custom: false })
    await saveTemplate(db, 'confirm', 'نص عربي {الاسم}', admin.id)
    expect(await getTemplate(db, 'confirm', 'en')).toMatchObject({ body: englishDefault, lang: 'en', custom: false })
    await saveTemplate(db, 'confirm', 'Hello {الاسم}', admin.id, 'en')
    expect(await getTemplate(db, 'confirm', 'en')).toMatchObject({ body: 'Hello {الاسم}', lang: 'en', custom: true })
    expect(await getTemplate(db, 'confirm')).toMatchObject({ body: 'نص عربي {الاسم}', custom: true, lang: 'ar' })
    expect(await db.all('SELECT key, lang FROM message_templates ORDER BY lang')).toEqual([{ key: 'confirm', lang: 'ar' }, { key: 'confirm', lang: 'en' }])
    await resetTemplate(db, 'confirm', 'en')
    expect((await getTemplates(db, 'en')).find((t) => t.key === 'confirm')).toMatchObject({ body: englishDefault, lang: 'en', custom: false })
    expect(await saveTemplate(db, 'confirm', 'x', admin.id, 'fr' as never)).toEqual({ ok: false, error: 'invalid' })
  })
})

describe('POST /lang', () => {
  let db: Db
  let bookingId: string
  let cookie: string | null
  const deps = (signedIn: boolean) => ({
    db: async () => db,
    booking: async () => (signedIn ? bookingId : null),
    setCookie: async (l: string) => { cookie = l },
  })
  const post = (fields: Record<string, string>, origin = 'https://sirajumrah.com') =>
    new Request('https://sirajumrah.com/lang', { method: 'POST', headers: { origin }, body: new URLSearchParams(fields) })
  const langOf = async () => (await db.first<{ lang: string }>('SELECT lang FROM bookings WHERE id = ?', bookingId))!.lang

  beforeEach(async () => {
    db = createDb(await migratedD1())
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error(r.error)
    bookingId = r.bookingId
    cookie = null
  })

  test('sets the cookie, the signed-in booking’s language, and goes back', async () => {
    const res = await handleLang(post({ lang: 'en', back: '/portal/help?x=1#top' }), deps(true))
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('https://sirajumrah.com/portal/help?x=1#top')
    expect(cookie).toBe('en')
    expect(await langOf()).toBe('en')
  })

  test('a visitor not signed in gets only the cookie', async () => {
    await handleLang(post({ lang: 'ur', back: '/register?trip=t1' }), deps(false))
    expect(cookie).toBe('ur')
    expect(await langOf()).toBe('ar')
  })

  test('an unknown language changes nothing; other sites are refused; back is always local', async () => {
    const res = await handleLang(post({ lang: 'fr', back: '/login' }), deps(true))
    expect(res.headers.get('location')).toBe('https://sirajumrah.com/login')
    expect(cookie).toBeNull()
    expect((await handleLang(post({ lang: 'en' }, 'https://evil.example'), deps(true))).status).toBe(403)
    expect(cookie).toBeNull()
    for (const back of ['https://evil.example/x', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '']) {
      const r = await handleLang(post({ lang: 'en', back }), deps(false))
      expect(r.headers.get('location'), back).toBe('https://sirajumrah.com/')
    }
    expect(safeBack('/guide#duas', 'https://sirajumrah.com/lang')).toBe('/guide#duas')
  })

  test('GET link: sets the cookie and the booking, goes back; a link from another site changes only this device', async () => {
    const get = (q: string, site?: string) =>
      new Request(`https://sirajumrah.com/lang?${q}`, { headers: site ? { 'sec-fetch-site': site } : {} })
    const res = await handleLangGet(get(`to=en&back=${encodeURIComponent('/portal/help?x=1')}`, 'same-origin'), deps(true))
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('https://sirajumrah.com/portal/help?x=1')
    expect(cookie).toBe('en')
    expect(await langOf()).toBe('en')
    await handleLangGet(get('to=ur&back=/portal', 'cross-site'), deps(true))
    expect(cookie).toBe('ur')
    expect(await langOf()).toBe('en')
    const bad = await handleLangGet(get('to=fr&back=//evil.example'), deps(true))
    expect(bad.headers.get('location')).toBe('https://sirajumrah.com/')
  })

  test('a database failure still switches the screens', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handleLang(post({ lang: 'en', back: '/portal' }), { ...deps(true), db: async () => { throw new Error('down') } })
    expect(res.status).toBe(303)
    expect(cookie).toBe('en')
    err.mockRestore()
  })
})
