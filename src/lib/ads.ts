import { dateRange } from './format'

/** The angle an ad takes; each speaks to a different reason to travel now. */
export type AdAngle = 'urgent' | 'season' | 'spiritual' | 'journey' | 'trust'
export type Season = 'ramadan' | 'holiday'

export interface AdTrip {
  id: string; name: string; depart_date: string; return_date: string; register_until: string
  visits_madinah: boolean; price_no_visa: number; price_with_visa: number
  /** The Makkah hotel, for the route map. */
  hotel?: string
}
export interface AdInput {
  trip: AdTrip; seatsLeft: number; today: string; license?: string; phone: string; site: string; showPrice?: boolean
  /** All the trip's seats, for the countdown's fill bar. */
  seatsTotal?: number
  /** A coupon printed on the image and written in the caption. */
  coupon?: { code: string; amount: number } | null
  /** Every trip still open, for the «all our trips» calendar. */
  upcoming?: { name: string; depart_date: string; return_date: string; full: boolean }[]
  /** A pilgrim's own published words (consented, approved), for «قالوا عنّا». Never edited. */
  quote?: { text: string; name: string; month: string } | null
}
export interface Ad {
  angle: AdAngle; label: string
  /** On the image: a small line above, the headline, a line under it, and up to three short points. */
  kicker: string; headline: string; sub: string; points: string[]
  dates: string; cta: string; price: string | null
  /** The same message in English, for the image's English version. */
  en: { kicker: string; headline: string; sub: string; points: string[]; dates: string; cta: string }
  /** The campaign photo that suits this angle best. */
  photo: string
  /** Texts to paste with the image. */
  whatsapp: string; instagram: string; english: string
}

export const ANGLE_NAMES: Record<AdAngle, string> = { urgent: 'استعجال', season: 'الموسم', spiritual: 'روحاني', journey: 'الرحلة', trust: 'الثقة' }

/** Arabic counting: one, two, three to ten, and eleven on. */
export function countWord(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return `${one} واحد`
  if (n === 2) return two
  return `${n} ${n <= 10 ? few : many}`
}

const hijriMonth = (iso: string) => Number(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)))
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
const enDates = (from: string, to: string) => {
  const f = new Date(`${from}T12:00:00Z`), t = new Date(`${to}T12:00:00Z`)
  const m = (d: Date) => d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })
  return f.getUTCMonth() === t.getUTCMonth() ? `${f.getUTCDate()}–${t.getUTCDate()} ${m(t)} ${t.getUTCFullYear()}` : `${f.getUTCDate()} ${m(f)} – ${t.getUTCDate()} ${m(t)} ${t.getUTCFullYear()}`
}

/** Ramadan from the Hijri calendar; a school holiday from the trip's name or the summer months. */
export function seasonOf(trip: { name: string; depart_date: string }): Season | null {
  if (hijriMonth(trip.depart_date) === 9 || trip.name.includes('رمضان')) return 'ramadan'
  const month = Number(trip.depart_date.slice(5, 7))
  if (/إجازة|اجازة|الصيف|العطلة/.test(trip.name) || (month >= 7 && month <= 8)) return 'holiday'
  return null
}

const money = (n: number) => n.toLocaleString('en-US')

/** The registration link; with a coupon, the code is filled in on the form. */
export function registerLink(input: Pick<AdInput, 'site' | 'trip' | 'coupon'>): string {
  return `${input.site}/register?trip=${encodeURIComponent(input.trip.id)}${input.coupon ? `&code=${encodeURIComponent(input.coupon.code)}` : ''}`
}

export function adAngles(input: AdInput): Ad[] {
  const { trip, seatsLeft, today, license, phone, site } = input
  const link = registerLink(input)
  const dates = dateRange(trip.depart_date, trip.return_date)
  const datesEn = enDates(trip.depart_date, trip.return_date)
  const tripDays = days(trip.depart_date, trip.return_date) + 1
  const cities = trip.visits_madinah ? 'مكة المكرمة والمدينة المنورة' : 'مكة المكرمة'
  const citiesEn = trip.visits_madinah ? 'Makkah & Madinah' : 'Makkah'
  // What matters to a resident choosing a campaign: the road is affordable and someone looks after them.
  const points = [cities, 'برًّا من الدوحة بحافلات مكيّفة', 'مشرف يرافقك طوال الرحلة']
  const pointsEn = [citiesEn, 'By road from Doha, A/C coaches', 'A supervisor with you all the way']
  const price = input.showPrice ? `من ${money(Math.min(trip.price_no_visa, trip.price_with_visa))} ريال` : null
  const left = days(today, trip.register_until)
  const season = seasonOf(trip)

  const make = (angle: AdAngle, kicker: string, headline: string, sub: string, en: { kicker: string; headline: string; sub: string }, photo: string): Ad => {
    const lines = [
      `🕋 *${headline}*`, sub, '',
      `📅 ${trip.name}: ${dates} (${countWord(tripDays, 'يوم', 'يومان', 'أيام', 'يومًا')})`, `📍 ${cities}`, '🚌 برًّا من الدوحة بحافلات مكيّفة', '🤝 مشرف من الحملة يرافقكم طوال الرحلة', '🏨 سكن قريب من الحرم',
      ...(price ? [`💰 ${price}`] : []),
      ...(license ? [`✅ حملة مرخّصة من وزارة الأوقاف · رقم القيد ${license}`] : []),
      ...(input.coupon ? [`🎁 كود الخصم *${input.coupon.code}*: وفّر ${money(input.coupon.amount)} ريال عند الحجز`] : []),
      '', `للتسجيل من جوالك في خمس دقائق:\n${link}`, `📞 واتساب واتصال: ${phone}`,
    ]
    const tags = ['#عمرة', '#عمرة_برا', '#الدوحة', '#قطر', '#حملة_سراج_الحرمين', '#مكة_المكرمة', ...(trip.visits_madinah ? ['#المدينة_المنورة'] : []), ...(season === 'ramadan' ? ['#عمرة_رمضان'] : []), '#Umrah', '#UmrahFromQatar']
    const english = [
      `🕋 ${en.headline}`, en.sub, '',
      `📅 ${datesEn} (${tripDays} days) · ${citiesEn}`, '🚌 By road from Doha in air-conditioned coaches', '🤝 A campaign supervisor with you all the way', '🏨 Hotel close to the Haram',
      ...(price ? [`💰 From QAR ${money(Math.min(trip.price_no_visa, trip.price_with_visa))}`] : []),
      ...(license ? [`✅ Licensed by the Ministry of Awqaf · Reg. no. ${license}`] : []),
      ...(input.coupon ? [`🎁 Code ${input.coupon.code}: save QAR ${money(input.coupon.amount)} when you book`] : []),
      '', `Register on your phone in 5 minutes:\n${link}`, `📞 Call / WhatsApp: ${phone}`,
    ].join('\n')
    return {
      angle, label: ANGLE_NAMES[angle], kicker, headline, sub, points, dates, cta: 'سجّل الآن', price,
      en: { ...en, points: pointsEn, dates: datesEn, cta: 'Register now' }, photo,
      whatsapp: lines.join('\n'), instagram: `${lines.join('\n').replace(/\*/g, '')}\n\n${tags.join(' ')}`, english,
    }
  }

  const ads: Ad[] = []
  // A full trip is not advertised; few seats or the last week to register put urgency first.
  if (seatsLeft > 0 && left >= 0 && (left <= 7 || seatsLeft <= 15)) {
    const few = seatsLeft <= 15
    const headline = few
      ? `بقيت ${countWord(seatsLeft, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')} فقط`
      : left === 0 ? 'اليوم آخر يوم للتسجيل' : `آخر ${countWord(left, 'يوم', 'يومين', 'أيام', 'يومًا')} للتسجيل`
    const headlineEn = few ? `Only ${seatsLeft} seat${seatsLeft === 1 ? '' : 's'} left` : left === 0 ? 'Registration closes today' : `Last ${left} day${left === 1 ? '' : 's'} to register`
    ads.push(make('urgent', trip.name, headline, 'احجز مقعدك قبل اكتمال الحافلة', { kicker: 'Umrah by road', headline: headlineEn, sub: 'Book your seat before the coach is full' }, 'boarding'))
  }
  if (season === 'ramadan') ads.push(make('season', 'عمرة في رمضان تعدل حجة', 'عمرة رمضان من الدوحة', 'اغتنم الشهر الفضيل في رحاب البيت الحرام', { kicker: 'Umrah in Ramadan', headline: 'Ramadan Umrah from Doha', sub: 'Spend the blessed month at the House of Allah' }, 'tawaf'))
  if (season === 'holiday') ads.push(make('season', trip.name, 'اجعل إجازتك عمرة', 'رحلة إيمانية تبقى معك طوال العام', { kicker: 'This holiday', headline: 'Make your holiday an Umrah', sub: 'A journey of faith that stays with you all year' }, 'nabawi'))
  ads.push(make('spiritual', 'لبيك اللهم عمرة', 'من الدوحة إلى بيت الله الحرام', trip.name, { kicker: 'Labbayk Allahumma Umrah', headline: 'From Doha to the House of Allah', sub: 'Umrah by road with a licensed campaign' }, 'tawaf'))
  ads.push(make('journey', 'عمرة برًّا', 'رحلة مريحة من الدوحة إلى الحرم', 'حافلات مكيّفة · مشرف يرافقك · سكن قريب', { kicker: 'Umrah by road', headline: 'A comfortable journey from Doha to the Haram', sub: 'A/C coaches · a supervisor with you · hotel nearby' }, 'highway'))
  ads.push(make('trust', 'حملة سراج الحرمين للعمرة', 'عمرتك في أيدٍ أمينة', license ? `حملة مرخّصة من وزارة الأوقاف · رقم القيد ${license}` : 'حملة مرخّصة من وزارة الأوقاف والشؤون الإسلامية', { kicker: 'Siraj Al-Haramain Umrah', headline: 'Your Umrah in trusted hands', sub: license ? `Licensed by the Ministry of Awqaf · Reg. no. ${license}` : 'Licensed by the Ministry of Awqaf' }, 'dua'))
  return ads
}

/** The luxury templates an ad can be laid out in, and the ones that break the routine. */
export type Template = 'royal' | 'glass' | 'arch' | 'ticket' | 'dua' | 'countdown' | 'route' | 'quiz' | 'calendar' | 'series' | 'quote'
export type Lang = 'ar' | 'en'

/** Everything a template writes on the image, from the trip data, in one language. */
export interface AdFacts {
  lang: Lang
  brand: string; dates: string; depart: string; back: string; length: string
  cities: string; destination: string; hijriYear: string
  phone: string; site: string; link: string; license: string; licenseShort: string
  /** The trip's own name in Arabic; a plain description in English. */
  tripName: string
  /** "Only 8 seats left" or "Last 2 days to register" when it is true; otherwise nothing. */
  badge: string | null
  price: string | null
  /** The headline that suits the season: a holiday, Ramadan, or neither. */
  seasonLine: string
  /** «كود الخصم X · وفّر Y ريال» when the ad carries a coupon. */
  coupon: string | null
  /** Days until the bus leaves, seats taken and in all (the countdown). */
  daysToGo: number; seatsTaken: number; seatsTotal: number
  /** Stops on the road, in order (the route map). */
  route: { place: string; note: string }[]
  /** Open trips for the calendar. */
  upcoming: { name: string; dates: string; full: boolean }[]
  /** The pilgrim's words exactly as written, and who said them. */
  quote: { text: string; by: string } | null
}

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dm = (iso: string, lang: Lang) => `${Number(iso.slice(8, 10))} ${(lang === 'ar' ? AR_MONTHS : EN_MONTHS)[Number(iso.slice(5, 7)) - 1]}`
const hijriYear = (iso: string) => new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).replace(/\D/g, '')

export function adFacts(input: AdInput, lang: Lang): AdFacts {
  const { trip, seatsLeft, today, license, phone, site } = input
  const ar = lang === 'ar'
  const total = input.seatsTotal ?? 0
  const sameMonth = trip.depart_date.slice(0, 7) === trip.return_date.slice(0, 7)
  const dates = ar
    ? sameMonth ? `${Number(trip.depart_date.slice(8, 10))} – ${dm(trip.return_date, 'ar')}` : `${dm(trip.depart_date, 'ar')} – ${dm(trip.return_date, 'ar')}`
    : enDates(trip.depart_date, trip.return_date)
  const n = days(trip.depart_date, trip.return_date) + 1
  const left = days(today, trip.register_until)
  let badge: string | null = null
  if (seatsLeft > 0 && left >= 0) {
    if (seatsLeft <= 15) badge = ar ? `بقيت ${countWord(seatsLeft, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')} فقط` : `Only ${seatsLeft} seat${seatsLeft === 1 ? '' : 's'} left`
    else if (left <= 7) badge = left === 0
      ? (ar ? 'اليوم آخر يوم للتسجيل' : 'Registration closes today')
      : (ar ? `آخر ${countWord(left, 'يوم', 'يومين', 'أيام', 'يومًا')} للتسجيل` : `Last ${left} day${left === 1 ? '' : 's'} to register`)
  }
  const low = Math.min(trip.price_no_visa, trip.price_with_visa)
  const season = seasonOf(trip)
  return {
    lang,
    brand: ar ? 'حملة سراج الحرمين للعمرة' : 'Siraj Al-Haramain Umrah',
    dates, depart: dm(trip.depart_date, lang), back: dm(trip.return_date, lang),
    length: ar ? countWord(n, 'يوم', 'يومان', 'أيام', 'يومًا') : `${n} days`,
    cities: ar ? (trip.visits_madinah ? 'مكة والمدينة' : 'مكة المكرمة') : (trip.visits_madinah ? 'Makkah & Madinah' : 'Makkah'),
    destination: ar ? 'مكة المكرمة' : 'Makkah',
    hijriYear: ar ? `${hijriYear(trip.depart_date)} هـ` : `${hijriYear(trip.depart_date)} AH`,
    phone, site: site.replace(/^https?:\/\//, ''), link: registerLink(input),
    license: ar
      ? (license ? `مرخّصة من وزارة الأوقاف · رقم القيد ${license}` : 'مرخّصة من وزارة الأوقاف والشؤون الإسلامية')
      : (license ? `Licensed by the Ministry of Awqaf · Reg. no. ${license}` : 'Licensed by the Ministry of Awqaf'),
    licenseShort: ar ? (license ? `مرخّصة · رقم القيد ${license}` : 'مرخّصة من وزارة الأوقاف') : (license ? `Licensed · Reg. no. ${license}` : 'Licensed by the Ministry of Awqaf'),
    tripName: ar ? trip.name : 'Umrah by road',
    badge,
    price: input.showPrice ? (ar ? `من ${money(low)} ريال` : `From QAR ${money(low)}`) : null,
    seasonLine: season === 'holiday' ? (ar ? 'اجعل إجازتك عمرة' : 'Make your holiday an Umrah')
      : season === 'ramadan' ? (ar ? 'عمرة رمضان من الدوحة' : 'Ramadan Umrah from Doha')
      : (ar ? 'من الدوحة إلى بيت الله' : 'From Doha to the House of Allah'),
    quote: input.quote ? { text: input.quote.text, by: ar ? `${input.quote.name} · معتمر في رحلة ${input.quote.month}` : `${input.quote.name} · pilgrim` } : null,
    coupon: input.coupon ? (ar ? `كود الخصم ${input.coupon.code} · وفّر ${money(input.coupon.amount)} ريال` : `Code ${input.coupon.code} · save QAR ${money(input.coupon.amount)}`) : null,
    daysToGo: Math.max(0, days(today, trip.depart_date)), seatsTotal: total, seatsTaken: Math.max(0, total - seatsLeft),
    route: ar ? [
      { place: 'الدوحة', note: `مقر الحملة · ${dm(trip.depart_date, 'ar')}` },
      { place: 'منفذ أبو سمرة', note: 'نعبر معًا إلى المملكة' },
      { place: 'مكة المكرمة', note: trip.hotel ? `${trip.hotel} · العمرة` : 'السكن قرب الحرم · العمرة' },
      ...(trip.visits_madinah ? [{ place: 'المدينة المنورة', note: 'الزيارة والصلاة في المسجد النبوي' }] : []),
      { place: 'العودة إلى الدوحة', note: dm(trip.return_date, 'ar') },
    ] : [
      { place: 'Doha', note: `Campaign office · ${dm(trip.depart_date, 'en')}` },
      { place: 'Abu Samra border', note: 'We cross into Saudi Arabia together' },
      { place: 'Makkah', note: trip.hotel ? `${trip.hotel} · Umrah` : 'Hotel near the Haram · Umrah' },
      ...(trip.visits_madinah ? [{ place: 'Madinah', note: "Ziyarah and prayer at the Prophet's Mosque" }] : []),
      { place: 'Back to Doha', note: dm(trip.return_date, 'en') },
    ],
    upcoming: (input.upcoming ?? []).map((u) => ({
      name: ar ? u.name : 'Umrah by road',
      dates: u.depart_date.slice(0, 7) === u.return_date.slice(0, 7) ? `${Number(u.depart_date.slice(8, 10))} – ${dm(u.return_date, lang)}` : `${dm(u.depart_date, lang)} – ${dm(u.return_date, lang)}`,
      full: u.full,
    })),
  }
}

/** The quiz questions for a WhatsApp status: answers people know from the Sunnah, nothing disputed. */
export const QUIZ: { q: string; a: string; qEn: string; aEn: string }[] = [
  { q: 'كم شوطًا في الطواف؟', a: 'سبعة أشواط', qEn: 'How many circuits in Tawaf?', aEn: 'Seven' },
  { q: 'من أين يبدأ السعي؟', a: 'من الصفا', qEn: 'Where does Sa’i begin?', aEn: 'At Safa' },
  { q: 'من أين يبدأ شوط الطواف؟', a: 'من الحجر الأسود', qEn: 'Where does each circuit of Tawaf begin?', aEn: 'At the Black Stone' },
  { q: 'ماذا يقول المعتمر عند الإحرام؟', a: '«لبيك عمرة»', qEn: 'What does a pilgrim say at Ihram?', aEn: '“Labbayk ‘Umrah”' },
  { q: 'كم شوطًا في السعي؟', a: 'سبعة أشواط', qEn: 'How many laps in Sa’i?', aEn: 'Seven' },
]

/** The three-part story series for one trip. */
export const SERIES = [
  { ar: 'قبل الرحلة', head: 'جهّز قلبك قبل حقيبتك', en: 'Before the trip', headEn: 'Prepare your heart before your bag' },
  { ar: 'في الطريق', head: 'كل ميل يقرّبك من بيت الله', en: 'On the road', headEn: 'Every mile brings you closer' },
  { ar: 'وصلنا', head: 'لبيك… ها نحن هنا', en: 'We have arrived', headEn: 'Labbayk… here we are' },
]

export interface Suggestion { title: string; why: string; template: Template; part?: number }

/**
 * «اقتراح اليوم»: what is worth posting today for this trip, from its dates and seats. The first fits best.
 */
export function suggestToday(input: AdInput): Suggestion[] {
  const { trip, today, seatsLeft } = input
  const toGo = days(today, trip.depart_date), toClose = days(today, trip.register_until)
  const total = input.seatsTotal ?? 0
  const filled = total ? (total - seatsLeft) / total : 0
  const out: Suggestion[] = []
  if (toGo < 0) return [{ title: 'رحلة جديدة', why: 'انتهت هذه الرحلة. اختر الرحلة القادمة من الأعلى.', template: 'calendar' }]
  if (toGo <= 1) out.push({ title: 'وصلنا / في الطريق', why: 'الرحلة تنطلق الآن: شارك الطريق ليعرف الناس أنكم تسافرون فعلًا.', template: 'series', part: toGo === 0 ? 1 : 0 })
  if (seatsLeft > 0 && seatsLeft <= 15) out.push({ title: `باقي ${countWord(seatsLeft, 'مقعد', 'مقعدان', 'مقاعد', 'مقعدًا')}`, why: 'المقاعد قليلة: الاستعجال يقنع المترددين.', template: 'countdown' })
  if (toClose >= 0 && toClose <= 10) out.push({ title: toClose === 0 ? 'اليوم آخر يوم للتسجيل' : `آخر ${countWord(toClose, 'يوم', 'يومين', 'أيام', 'يومًا')} للتسجيل`, why: 'باب التسجيل يُغلق قريبًا.', template: 'countdown' })
  if (filled >= 0.6 && seatsLeft > 15) out.push({ title: `امتلأ ${Math.round(filled * 100)}٪`, why: 'الإقبال دليل ثقة: اعرضه.', template: 'countdown' })
  if (toGo > 10) out.push({ title: 'خريطة الرحلة', why: 'يعرف الناس شكل الرحلة من أولها لآخرها قبل أن يسألوا.', template: 'route' })
  out.push({ title: 'سؤال للحالة', why: 'سؤال سهل في حالة واتساب يجلب ردودًا ومحادثات جديدة.', template: 'quiz' })
  if ((input.upcoming?.length ?? 0) > 1) out.push({ title: 'كل رحلاتنا', why: 'صورة واحدة بكل الرحلات المفتوحة ومواعيدها.', template: 'calendar' })
  out.push({ title: 'سلسلة الرحلة', why: 'ثلاث حالات على ثلاثة أيام: قبل الرحلة، في الطريق، وصلنا.', template: 'series', part: 0 })
  return out.slice(0, 3)
}

/** The templates in the order they are offered, each with the photo it was designed around and the caption it pairs with. */
export const TEMPLATES: { key: Template; name: string; photo: string; angle: AdAngle }[] = [
  { key: 'royal', name: 'الملكي', photo: 'haram-night', angle: 'spiritual' },
  { key: 'ticket', name: 'التذكرة', photo: 'kaaba-dawn', angle: 'journey' },
  { key: 'dua', name: 'الدعاء', photo: 'dua-night', angle: 'spiritual' },
  { key: 'arch', name: 'المحراب', photo: 'nabawi-sunset', angle: 'journey' },
  { key: 'glass', name: 'الزجاجي', photo: 'kaaba-dawn', angle: 'season' },
  { key: 'countdown', name: 'العدّ التنازلي', photo: 'haram-night', angle: 'urgent' },
  { key: 'route', name: 'خريطة الرحلة', photo: 'bus-highway', angle: 'journey' },
  { key: 'quiz', name: 'سؤال الحالة', photo: 'kaaba-dawn', angle: 'spiritual' },
  { key: 'calendar', name: 'كل رحلاتنا', photo: 'nabawi-sunset', angle: 'trust' },
  { key: 'series', name: 'سلسلة الرحلة', photo: 'boarding-doha', angle: 'journey' },
  { key: 'quote', name: 'قالوا عنّا', photo: 'supervisor-care', angle: 'trust' },
]

/** The caption to send with a template: an urgent one when seats or days are few, otherwise the template's own. */
export function captionFor(ads: Ad[], template: Template, quote?: AdInput['quote']): Ad {
  if (template === 'quote' && quote) {
    const base = ads.find((a) => a.angle === 'trust') ?? ads[0]
    const said = `«${quote.text}»\n— ${quote.name}، معتمر في رحلة ${quote.month}\n\n`
    return { ...base, whatsapp: said + base.whatsapp, instagram: said + base.instagram }
  }
  if (template === 'quiz' || template === 'series') return ads.find((a) => a.angle === 'spiritual')!
  const urgent = ads.find((a) => a.angle === 'urgent')
  if (urgent) return urgent
  const want = TEMPLATES.find((t) => t.key === template)!.angle
  return ads.find((a) => a.angle === want) ?? ads.find((a) => a.angle === 'spiritual')!
}
