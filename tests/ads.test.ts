import { describe, expect, test } from 'vitest'
import { adAngles, countWord, seasonOf, type AdInput } from '@/lib/ads'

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
