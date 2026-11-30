import { dateRange } from './format'

/** The angle an ad takes; each speaks to a different reason to travel now. */
export type AdAngle = 'urgent' | 'season' | 'spiritual' | 'journey' | 'trust'
export type Season = 'ramadan' | 'holiday'

export interface AdTrip {
  id: string; name: string; depart_date: string; return_date: string; register_until: string
  visits_madinah: boolean; price_no_visa: number; price_with_visa: number
}
export interface AdInput { trip: AdTrip; seatsLeft: number; today: string; license?: string; phone: string; site: string; showPrice?: boolean }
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

export function adAngles(input: AdInput): Ad[] {
  const { trip, seatsLeft, today, license, phone, site } = input
  const link = `${site}/register?trip=${encodeURIComponent(trip.id)}`
  const dates = dateRange(trip.depart_date, trip.return_date)
  const datesEn = enDates(trip.depart_date, trip.return_date)
  const tripDays = days(trip.depart_date, trip.return_date) + 1
  const cities = trip.visits_madinah ? 'مكة المكرمة والمدينة المنورة' : 'مكة المكرمة'
  const citiesEn = trip.visits_madinah ? 'Makkah & Madinah' : 'Makkah'
  // What matters to a resident choosing a campaign: the road is affordable, the visa is handled, someone looks after them.
  const points = [cities, 'برًّا من الدوحة بحافلات مكيّفة', 'التأشيرة علينا ومشرف يرافقك']
  const pointsEn = [citiesEn, 'By road from Doha, A/C coaches', 'Visa arranged · supervisor with you']
  const price = input.showPrice ? `من ${money(Math.min(trip.price_no_visa, trip.price_with_visa))} ريال` : null
  const left = days(today, trip.register_until)
  const season = seasonOf(trip)

  const make = (angle: AdAngle, kicker: string, headline: string, sub: string, en: { kicker: string; headline: string; sub: string }, photo: string): Ad => {
    const lines = [
      `🕋 *${headline}*`, sub, '',
      `📅 ${trip.name}: ${dates} (${countWord(tripDays, 'يوم', 'يومان', 'أيام', 'يومًا')})`, `📍 ${cities}`, '🚌 برًّا من الدوحة بحافلات مكيّفة', '🛂 نستخرج لك تأشيرة العمرة', '🤝 مشرف من الحملة يرافقكم طوال الرحلة', '🏨 سكن قريب من الحرم',
      ...(price ? [`💰 ${price}`] : []),
      ...(license ? [`✅ حملة مرخّصة من وزارة الأوقاف · رقم القيد ${license}`] : []),
      '', `للتسجيل من جوالك في خمس دقائق:\n${link}`, `📞 واتساب واتصال: ${phone}`,
    ]
    const tags = ['#عمرة', '#عمرة_برا', '#الدوحة', '#قطر', '#حملة_سراج_الحرمين', '#مكة_المكرمة', ...(trip.visits_madinah ? ['#المدينة_المنورة'] : []), ...(season === 'ramadan' ? ['#عمرة_رمضان'] : []), '#Umrah', '#UmrahFromQatar']
    const english = [
      `🕋 ${en.headline}`, en.sub, '',
      `📅 ${datesEn} (${tripDays} days) · ${citiesEn}`, '🚌 By road from Doha in air-conditioned coaches', '🛂 Umrah visa arranged for you', '🤝 A campaign supervisor with you all the way', '🏨 Hotel close to the Haram',
      ...(price ? [`💰 From QAR ${money(Math.min(trip.price_no_visa, trip.price_with_visa))}`] : []),
      ...(license ? [`✅ Licensed by the Ministry of Awqaf · Reg. no. ${license}`] : []),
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
  ads.push(make('journey', 'عمرة برًّا', 'رحلة مريحة من الدوحة إلى الحرم', 'حافلات مكيّفة · التأشيرة علينا · سكن قريب', { kicker: 'Umrah by road', headline: 'A comfortable journey from Doha to the Haram', sub: 'A/C coaches · visa arranged · hotel nearby' }, 'highway'))
  ads.push(make('trust', 'حملة سراج الحرمين للعمرة', 'عمرتك في أيدٍ أمينة', license ? `حملة مرخّصة من وزارة الأوقاف · رقم القيد ${license}` : 'حملة مرخّصة من وزارة الأوقاف والشؤون الإسلامية', { kicker: 'Siraj Al-Haramain Umrah', headline: 'Your Umrah in trusted hands', sub: license ? `Licensed by the Ministry of Awqaf · Reg. no. ${license}` : 'Licensed by the Ministry of Awqaf' }, 'dua'))
  return ads
}
