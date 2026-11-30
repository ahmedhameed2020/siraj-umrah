import { describe, expect, test } from 'vitest'
import { adAngles, adFacts, captionFor, countWord, seasonOf, type AdInput } from '@/lib/ads'

const base: AdInput = {
  trip: { id: 'trip-2026-12-18', name: 'عمرة إجازة نصف العام', depart_date: '2026-12-18', return_date: '2026-12-28', register_until: '2026-12-10', visits_madinah: true, price_no_visa: 575, price_with_visa: 1025 },
  seatsLeft: 60, today: '2026-11-30', license: '35', phone: '+974 7035 0263', site: 'https://sirajumrah.com',
}

describe('season', () => {
  test('a trip in Ramadan, a school-holiday trip, or neither', () => {
    expect(seasonOf({ name: 'عمرة', depart_date: '2027-02-20' })).toBe('ramadan')
    expect(seasonOf({ name: 'عمرة إجازة نصف العام', depart_date: '2026-12-18' })).toBe('holiday')
    expect(seasonOf({ name: 'عمرة الصيف', depart_date: '2027-07-10' })).toBe('holiday')
    expect(seasonOf({ name: 'عمرة شعبان', depart_date: '2027-01-21' })).toBeNull()
  })
})

describe('counted words', () => {
  test('Arabic counting agrees with the number', () => {
    expect(countWord(1, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')).toBe('مقعد واحد')
    expect(countWord(2, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')).toBe('مقعدان')
    expect(countWord(7, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')).toBe('7 مقاعد')
    expect(countWord(15, 'يوم', 'يومان', 'أيام', 'يومًا')).toBe('15 يومًا')
  })
})

describe('ad angles', () => {
  test('a season comes first, then faith, the journey and trust; nothing urgent while seats and time are plenty', () => {
    const ads = adAngles(base)
    expect(ads.map((a) => a.angle)).toEqual(['season', 'spiritual', 'journey', 'trust'])
    expect(ads[0].headline).toContain('إجازتك')
    expect(ads.find((a) => a.angle === 'trust')!.sub).toContain('35')
  })

  test('few seats or the last days to register put an urgent ad first, with the real count', () => {
    expect(adAngles({ ...base, seatsLeft: 8 })[0]).toMatchObject({ angle: 'urgent', headline: 'بقيت 8 مقاعد فقط' })
    expect(adAngles({ ...base, today: '2026-12-07' })[0]).toMatchObject({ angle: 'urgent', headline: 'آخر 3 أيام للتسجيل' })
    expect(adAngles({ ...base, today: '2026-12-10' })[0].headline).toBe('اليوم آخر يوم للتسجيل')
  })

  test('the texts to post carry the dates, the cities, the registration link and phone, and no price unless asked', () => {
    const [ad] = adAngles(base)
    expect(ad.dates).toBe('18 – 28 ديسمبر 2026')
    expect(ad.points).toContain('مكة المكرمة والمدينة المنورة')
    for (const text of [ad.whatsapp, ad.instagram]) {
      expect(text).toContain('https://sirajumrah.com/register?trip=trip-2026-12-18')
      expect(text).toContain('+974 7035 0263')
      expect(text).not.toContain('575')
    }
    expect(ad.instagram).toContain('#عمرة')
    expect(ad.english).toContain('Umrah')
    for (const text of [ad.whatsapp, ad.instagram, ad.english, ...ad.points]) expect(text).not.toMatch(/تأشير|visa/i)
    const priced = adAngles({ ...base, showPrice: true })[0]
    expect(priced.whatsapp).toContain('575')
  })

  test('a full trip gets no seats ad, and the trip length is counted properly', () => {
    const full = adAngles({ ...base, seatsLeft: 0 })
    expect(full.some((a) => a.angle === 'urgent')).toBe(false)
    expect(adAngles(base)[0].whatsapp).toContain('11 يومًا')
  })

  test('a Ramadan trip speaks of Ramadan', () => {
    const ads = adAngles({ ...base, trip: { ...base.trip, name: 'عمرة', depart_date: '2027-02-20', return_date: '2027-03-01', register_until: '2027-02-10' } })
    expect(ads[0].headline).toContain('رمضان')
  })
})

describe('template facts', () => {
  test('Arabic facts fill the templates from the trip data', () => {
    const f = adFacts(base, 'ar')
    expect(f).toMatchObject({
      brand: 'حملة سراج الحرمين للعمرة', dates: '18 – 28 ديسمبر', depart: '18 ديسمبر', back: '28 ديسمبر',
      length: '11 يومًا', cities: 'مكة والمدينة', destination: 'مكة المكرمة', hijriYear: '1448 هـ',
      phone: '+974 7035 0263', site: 'sirajumrah.com', link: 'https://sirajumrah.com/register?trip=trip-2026-12-18',
      license: 'مرخّصة من وزارة الأوقاف · رقم القيد 35', badge: null, price: null,
    })
    expect(f.seasonLine).toBe('اجعل إجازتك عمرة')
    expect(f).toMatchObject({ licenseShort: 'مرخّصة · رقم القيد 35', tripName: 'عمرة إجازة نصف العام' })
  })

  test('English facts read naturally', () => {
    const f = adFacts(base, 'en')
    expect(f).toMatchObject({ brand: 'Siraj Al-Haramain Umrah', dates: '18–28 Dec 2026', depart: '18 Dec', back: '28 Dec', length: '11 days', cities: 'Makkah & Madinah', seasonLine: 'Make your holiday an Umrah' })
    expect(f.license).toBe('Licensed by the Ministry of Awqaf · Reg. no. 35')
    expect(f).toMatchObject({ licenseShort: 'Licensed · Reg. no. 35', tripName: 'Umrah by road' })
  })

  test('few seats or a closing date add a badge; the price shows only when asked', () => {
    expect(adFacts({ ...base, seatsLeft: 8 }, 'ar').badge).toBe('بقيت 8 مقاعد فقط')
    expect(adFacts({ ...base, today: '2026-12-08' }, 'en').badge).toBe('Last 2 days to register')
    expect(adFacts({ ...base, seatsLeft: 0 }, 'ar').badge).toBeNull()
    expect(adFacts({ ...base, showPrice: true }, 'ar').price).toBe('من 575 ريال')
    expect(adFacts({ ...base, showPrice: true }, 'en').price).toBe('From QAR 575')
  })

  test('a trip without Madinah, months that differ, and no licence on file', () => {
    const f = adFacts({ ...base, license: undefined, trip: { ...base.trip, visits_madinah: false, depart_date: '2027-01-28', return_date: '2027-02-04', name: 'عمرة شعبان' } }, 'ar')
    expect(f).toMatchObject({ cities: 'مكة المكرمة', dates: '28 يناير – 4 فبراير', length: '8 أيام', license: 'مرخّصة من وزارة الأوقاف والشؤون الإسلامية' })
    expect(f.seasonLine).toBe('من الدوحة إلى بيت الله')
  })
})

describe('captions for templates', () => {
  test('each template pairs with its own caption, and urgency wins when it applies', () => {
    expect(captionFor(adAngles(base), 'royal').angle).toBe('spiritual')
    expect(captionFor(adAngles(base), 'ticket').angle).toBe('journey')
    expect(captionFor(adAngles(base), 'glass').angle).toBe('season')
    const plain = { ...base, trip: { ...base.trip, name: 'عمرة شعبان', depart_date: '2027-01-21', return_date: '2027-01-31', register_until: '2027-01-10' } }
    expect(captionFor(adAngles(plain), 'glass').angle).toBe('spiritual')
    expect(captionFor(adAngles({ ...base, seatsLeft: 5 }), 'arch').angle).toBe('urgent')
  })
})
