import { describe, expect, test } from 'vitest'
import { trFor } from '@/i18n/server'
import { stageOf, tripMoment, visaChip, visaSteps, type StageInput } from '@/lib/portalStage'

// A trip of 18–23 December 2026; "today" is moved around it.
const base = (over: Partial<StageInput> = {}): StageInput => ({
  status: 'paid', service: 'trip_visa', paid: 3000, remaining: 0, holdUntil: null,
  departDate: '2026-12-18', returnDate: '2026-12-23', today: '2026-11-20',
  missing: [], visas: [{ name: 'محمد', status: 'issued' }], ...over,
})
const PASSPORT = { name: 'محمد', kind: 'passport' as const, unclear: false }

describe('tripMoment', () => {
  test('before, during (both ends included) and after', () => {
    expect(tripMoment('2026-12-18', '2026-12-23', '2026-12-11')).toEqual({ phase: 'before', days: 7 })
    expect(tripMoment('2026-12-18', '2026-12-23', '2026-12-18')).toEqual({ phase: 'during', day: 1, of: 6 })
    expect(tripMoment('2026-12-18', '2026-12-23', '2026-12-23')).toEqual({ phase: 'during', day: 6, of: 6 })
    expect(tripMoment('2026-12-18', '2026-12-23', '2026-12-24')).toEqual({ phase: 'after' })
  })
})

describe('stageOf', () => {
  test('cancelled and expired bookings get the closed card, whatever else is true', () => {
    const c = stageOf(base({ status: 'cancelled', remaining: 500, missing: [PASSPORT], today: '2026-12-19' }))
    expect(c).toMatchObject({ kind: 'cancelled', title: 'هذا الحجز ملغي', cta: { href: '/portal/help' } })
    expect(stageOf(base({ status: 'expired' }))).toMatchObject({ kind: 'cancelled', title: 'انتهت مهلة الدفع' })
  })

  test('a receipt under review says so before anything else', () => {
    expect(stageOf(base({ status: 'review', remaining: 1000, paid: 0, missing: [PASSPORT] }))).toMatchObject({ kind: 'review', title: 'نراجع إيصالك', cta: null, tone: 'info' })
  })

  test('during the trip: day N of M, the city, hotel and room, and a call to the supervisor', () => {
    const s = stageOf(base({
      today: '2026-12-20', remaining: 200, missing: [PASSPORT],
      trip: { city: 'makkah', hotel: 'فندق الصفوة', room: '512', supervisor: { name: 'خالد', phone: '+974 5555 0000' } },
    }))
    expect(s.kind).toBe('during')
    expect(s.eyebrow).toBe('اليوم 3 من 6')
    expect(s.title).toBe('أنت في مكة المكرمة')
    expect(s.facts).toEqual([{ label: 'الفندق', value: 'فندق الصفوة' }, { label: 'الغرفة', value: '512' }])
    expect(s.cta).toEqual({ label: 'اتصل بالمشرف خالد', href: 'tel:+97455550000' })
    expect(s.secondary?.href).toContain('maps.google.com')
  })

  test('during the trip without a supervisor phone, the companion is offered instead', () => {
    const s = stageOf(base({ today: '2026-12-18', trip: { city: 'madinah' } }))
    expect(s).toMatchObject({ kind: 'during', title: 'أنت في المدينة المنورة', cta: { href: '/guide/umrah' }, secondary: null })
    expect(stageOf(base({ today: '2026-12-18' })).title).toBe('تقبّل الله منك')
  })

  test('the travel week (≤7 days): countdown, bus and meeting point, ahead of money and documents', () => {
    const s = stageOf(base({ today: '2026-12-11', remaining: 500, missing: [PASSPORT], trip: { bus: 2, time: '05:30', meeting: 'مقر الحملة', mapUrl: 'https://maps.example/x' } }))
    expect(s).toMatchObject({ kind: 'travel_week', eyebrow: 'باقي 7 أيام على الرحلة', title: 'تتحرك الحافلة 2 الساعة 05:30', countdownTo: '2026-12-18T05:30:00+03:00' })
    expect(s.cta).toEqual({ label: 'افتح الخريطة', href: 'https://maps.example/x' })
    expect(s.facts.map((f) => f.label)).toEqual(['مكان التجمع', 'الحافلة', 'الساعة'])
    const tomorrow = stageOf(base({ today: '2026-12-17' }))
    expect(tomorrow).toMatchObject({ kind: 'travel_week', eyebrow: 'الرحلة غدًا', countdownTo: null, cta: { href: '/portal/wallet' } })
    expect(stageOf(base({ today: '2026-12-10' })).kind).toBe('ready') // 8 days out
  })

  test('visa-only bookings never get the travel cards', () => {
    expect(stageOf(base({ service: 'visa_only', today: '2026-12-15' })).kind).toBe('ready')
    expect(stageOf(base({ service: 'visa_only', today: '2026-12-19' })).kind).toBe('ready')
    expect(stageOf(base({ service: 'visa_only', today: '2026-12-19' })).subtitle).toBe('تأشيرتك جاهزة في حافظتك.')
  })

  test('documents come first once a deposit is paid, even with money still owed', () => {
    const s = stageOf(base({ paid: 1000, remaining: 2000, missing: [PASSPORT, { name: 'سعيد', kind: 'photo', unclear: false }] }))
    expect(s).toMatchObject({ kind: 'docs', tone: 'action', title: 'ارفع صورة الجواز لـ محمد', cta: { href: '/portal/wallet#docs' } })
    expect(s.subtitle).toContain('وصورة أخرى')
  })

  test('an unclear document is asked for again before a missing one', () => {
    const s = stageOf(base({ missing: [PASSPORT, { name: 'سعيد', kind: 'photo', unclear: true }] }))
    expect(s.title).toBe('أعد رفع الصورة الشخصية لـ سعيد')
  })

  test('nothing paid and money owed: pay first, with the hold deadline', () => {
    const s = stageOf(base({ paid: 0, remaining: 3000, holdUntil: '2026-11-22T11:30:00Z', missing: [PASSPORT] }))
    expect(s).toMatchObject({ kind: 'pay', title: 'ادفع لتثبيت مقعدك: 3,000 ريال', cta: { href: '/pay' } })
    expect(s.subtitle).toBe('مقعدك محجوز مؤقتًا حتى الأحد 22 نوفمبر، 14:30.')
    expect(stageOf(base({ paid: 0, remaining: 3000 })).subtitle).toBe('ادفع عربونًا أو المبلغ كله ليثبت مقعدك.')
  })

  test('a deposit made and documents complete: pay the rest', () => {
    expect(stageOf(base({ paid: 1000, remaining: 2000 }))).toMatchObject({ kind: 'pay', title: 'ادفع الباقي: 2,000 ريال', subtitle: 'مقعدك ثابت بالعربون. أكمل الباقي قبل السفر.' })
  })

  test('no price set yet and documents missing: documents', () => {
    expect(stageOf(base({ paid: 0, remaining: null, missing: [PASSPORT] })).kind).toBe('docs')
  })

  test('paid, documents in, a visa not issued yet: the per-person visa timeline', () => {
    const s = stageOf(base({ visas: [{ name: 'محمد', status: 'issued' }, { name: 'سعيد', status: 'applied' }] }))
    expect(s).toMatchObject({ kind: 'visa', tone: 'info', title: 'التأشيرة قيد الإجراء', cta: null })
    expect(s.visas.map((v) => [v.name, v.label])).toEqual([['محمد', 'صدرت'], ['سعيد', 'قُدّمت']])
  })

  test('a rejected visa asks the pilgrim to contact us', () => {
    const s = stageOf(base({ visas: [{ name: 'محمد', status: 'rejected' }] }))
    expect(s).toMatchObject({ kind: 'visa', tone: 'action', title: 'التأشيرة تحتاج تواصلًا معنا', cta: { href: '/portal/help' } })
  })

  test('nobody needing a campaign visa (Gulf nationals on a trip) is ready', () => {
    expect(stageOf(base({ service: 'trip', visas: [] })).kind).toBe('ready')
  })

  test('after return: the one ask, unless money is still owed', () => {
    const s = stageOf(base({ today: '2026-12-26', ask: { label: 'اكتب رأيك', href: '#quote' }, visas: [{ name: 'محمد', status: 'applied' }], missing: [PASSPORT] }))
    expect(s).toMatchObject({ kind: 'after', eyebrow: 'حمدًا لله على السلامة', cta: { label: 'اكتب رأيك', href: '#quote' } })
    expect(stageOf(base({ today: '2026-12-26', paid: 1000, remaining: 500 })).kind).toBe('pay')
    expect(stageOf(base({ today: '2026-12-26', service: 'visa_only' })).eyebrow).toBe('تقبّل الله منك')
    expect(stageOf(base({ today: '2026-12-26' }))).toMatchObject({ cta: null, title: 'نراك في رحلتك القادمة بإذن الله' })
    expect(stageOf(base({ today: '2026-12-26', ask: { label: 'ادعُ', href: '#ask', title: 'شارك الأجر', text: 'لقريبك خصم' } }))).toMatchObject({ title: 'شارك الأجر', subtitle: 'لقريبك خصم', cta: { label: 'ادعُ', href: '#ask' } })
  })

  test('everything done: ready, with the departure day and the wallet', () => {
    expect(stageOf(base())).toMatchObject({ kind: 'ready', title: 'كل شيء جاهز', subtitle: 'نراك الجمعة 18 ديسمبر في مقر الحملة بإذن الله.', cta: { href: '/portal/wallet' } })
  })
})

describe('visa chips and steps', () => {
  test('words per status', () => {
    expect(visaChip('أ', 'none')).toEqual({ name: 'أ', status: 'none', label: 'لم تُقدَّم', tone: 'info' })
    expect(visaChip('أ', 'issued').tone).toBe('ok')
    expect(visaChip('أ', 'rejected').label).toBe('رُفضت — تواصل معنا')
  })
  test('the timeline marks done, current and failed steps', () => {
    expect(visaSteps('none').map((s) => s.state)).toEqual(['now', 'todo', 'todo'])
    expect(visaSteps('applied').map((s) => s.state)).toEqual(['done', 'now', 'todo'])
    expect(visaSteps('issued').map((s) => s.state)).toEqual(['done', 'done', 'done'])
    expect(visaSteps('rejected').map((s) => [s.label, s.state])).toEqual([['البيانات', 'done'], ['قُدّمت', 'done'], ['رُفضت', 'failed']])
  })
})

describe('in other languages', () => {
  const tr = (l: 'en' | 'ur') => { const { t, fmt } = trFor(l); return { t, fmt } }
  test('English: words, money and days from the dictionary', () => {
    expect(stageOf(base({ paid: 0, remaining: 3000, holdUntil: '2026-11-22T11:30:00Z' }), tr('en'))).toMatchObject({
      kind: 'pay', title: 'Pay to secure your seat: QAR 3,000', subtitle: 'Your seat is held until Sunday 22 November, 14:30.',
    })
    expect(stageOf(base({ today: '2026-12-11', trip: { bus: 2, time: '05:30' } }), tr('en'))).toMatchObject({ eyebrow: '7 days to the trip', title: 'Bus 2 departs at 05:30' })
    expect(stageOf(base({ missing: [PASSPORT, { name: 'سعيد', kind: 'photo', unclear: false }], paid: 1000, remaining: 0 }), tr('en')).subtitle).toContain('Then one more photo.')
    expect(visaChip('أ', 'rejected', trFor('en').t).label).toBe('Rejected — contact us')
  })
  test('Urdu', () => {
    expect(stageOf(base(), tr('ur'))).toMatchObject({ kind: 'ready', title: 'سب کچھ تیار ہے' })
    expect(visaSteps('applied', trFor('ur').t).map((s) => s.label)).toEqual(['تفصیلات', 'جمع ہو گیا', 'جاری ہو گیا'])
  })
})
