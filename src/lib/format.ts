import { ROOM_TYPES, type RoomType } from './rules'

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const DAY_WORDS = ['', 'يوم', 'يومان', 'ثلاثة أيام', 'أربعة أيام', 'خمسة أيام', 'ستة أيام', 'سبعة أيام', 'ثمانية أيام', 'تسعة أيام', 'عشرة أيام']

export const ROOM_NAMES: Record<RoomType, string> = { double: 'ثنائية', triple: 'ثلاثية', quad: 'رباعية', quint: 'خماسية' }

const parts = (date: string) => date.split('-').map(Number) as [number, number, number]
const utc = (date: string) => { const [y, m, d] = parts(date); return Date.UTC(y, m - 1, d) }

/** "الجمعة 18 ديسمبر" from YYYY-MM-DD. */
export function dayLabel(date: string): string {
  const [, m, d] = parts(date)
  return `${WEEKDAYS[new Date(utc(date)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`
}

/** "18 ديسمبر" from YYYY-MM-DD. */
export function dayMonth(date: string): string {
  const [, m, d] = parts(date)
  return `${d} ${MONTHS[m - 1]}`
}

/** "18 – 28 ديسمبر 2026", or both ends in full when the months differ. */
export function dateRange(from: string, to: string): string {
  const [fy, fm, fd] = parts(from)
  const [ty, tm, td] = parts(to)
  if (fy === ty && fm === tm) return `${fd} – ${td} ${MONTHS[tm - 1]} ${ty}`
  return `${fd} ${MONTHS[fm - 1]} ${fy} – ${td} ${MONTHS[tm - 1]} ${ty}`
}

export function tripDays(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000)
}

export function daysWord(days: number): string {
  return DAY_WORDS[days] ?? `${days} يومًا`
}

export function money(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function roomsLabel(rooms: RoomType[]): string {
  const names = ROOM_TYPES.filter((r) => rooms.includes(r)).map((r) => ROOM_NAMES[r])
  return `غرف ${names.join(' و')}`
}

/** An IBAN in groups of four, easier to read and compare. */
export function groupIban(iban: string): string {
  return iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')
}

export const genderLabel = (g: string) => (g === 'male' ? 'ذكر' : g === 'female' ? 'أنثى' : '—')

const NEEDED: [string, string][] = [
  ['name_en', 'الاسم بالإنجليزية'], ['nationality', 'الجنسية'], ['gender', 'الجنس'], ['birth_date', 'تاريخ الميلاد'],
  ['passport_no', 'رقم الجواز'], ['passport_expiry', 'انتهاء الجواز'],
]
/** What an imported pilgrim still lacks, in Arabic; empty when complete. */
export function missingFields(p: object): string[] {
  return NEEDED.filter(([k]) => !(p as Record<string, unknown>)[k]).map(([, label]) => label)
}

/** A Qatari number always as +974 XXXX XXXX; any other number as it was written. */
export function showPhone(v: string): string {
  const d = (v ?? '').replace(/\D/g, '')
  const local = d.length === 8 ? d : d.length === 11 && d.startsWith('974') ? d.slice(3) : ''
  return local ? `+974 ${local.slice(0, 4)} ${local.slice(4)}` : v
}

/** «منذ ٣ أيام» style, in Qatar time, for when someone last did something. */
export function sinceLabel(iso: string | null, now: Date): string {
  if (!iso) return 'لم يدخل بعد'
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000))
  if (minutes < 2) return 'الآن'
  if (minutes < 60) return `منذ ${minutes} دقيقة`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? 'منذ ساعة' : hours === 2 ? 'منذ ساعتين' : `منذ ${hours} ساعات`
  const days = Math.round(hours / 24)
  if (days === 1) return 'أمس'
  if (days === 2) return 'منذ يومين'
  if (days < 30) return `منذ ${days} ${days <= 10 ? 'أيام' : 'يومًا'}`
  const months = Math.round(days / 30)
  return months === 1 ? 'منذ شهر' : months === 2 ? 'منذ شهرين' : `منذ ${months} ${months <= 10 ? 'أشهر' : 'شهرًا'}`
}

/** A date and time in Qatar, e.g. «٣ ديسمبر ٩:١٢ م». */
export function qatarStamp(iso: string): string {
  return new Intl.DateTimeFormat('ar-QA', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}
