import { describe, expect, test } from 'vitest'
import { adAngles, adFacts, registerLink, suggestToday, type AdInput } from '@/lib/ads'

const base: AdInput = {
  trip: { id: 't1', name: 'رحلة رجب', depart_date: '2027-01-20', return_date: '2027-01-28', register_until: '2027-01-12', visits_madinah: true, price_no_visa: 600, price_with_visa: 1050, hotel: 'الرابح' },
  seatsLeft: 40, seatsTotal: 98, today: '2026-12-10', phone: '+974 3029 8715', site: 'https://sirajumrah.com',
}

describe('ads, second round', () => {
  test('a coupon goes into the link, onto the image and into every caption', () => {
    const input = { ...base, coupon: { code: 'RAJAB100', amount: 100 } }
    expect(registerLink(input)).toBe('https://sirajumrah.com/register?trip=t1&code=RAJAB100')
    expect(adFacts(input, 'ar').coupon).toBe('كود الخصم RAJAB100 · وفّر 100 ريال')
    const ad = adAngles(input)[0]
    expect(ad.whatsapp).toContain('RAJAB100')
    expect(ad.english).toContain('RAJAB100')
    expect(adFacts(base, 'ar').coupon).toBeNull()
  })

  test('countdown and route facts come from the trip', () => {
    const f = adFacts(base, 'ar')
    expect(f).toMatchObject({ daysToGo: 41, seatsTaken: 58, seatsTotal: 98 })
    expect(f.route.map((r) => r.place)).toEqual(['الدوحة', 'منفذ أبو سمرة', 'مكة المكرمة', 'المدينة المنورة', 'العودة إلى الدوحة'])
    expect(f.route[2].note).toContain('الرابح')
  })

  test("today's suggestion follows seats and dates", () => {
    expect(suggestToday(base)[0].template).toBe('route')
    expect(suggestToday({ ...base, seatsLeft: 8 })[0]).toMatchObject({ template: 'countdown', title: 'باقي 8 مقاعد' })
    expect(suggestToday({ ...base, today: '2027-01-20' })[0]).toMatchObject({ template: 'series', part: 1 })
    expect(suggestToday({ ...base, today: '2027-02-01' })[0].template).toBe('calendar')
  })
})
