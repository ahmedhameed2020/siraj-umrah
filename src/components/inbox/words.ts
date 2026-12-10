import type { IconName } from '@/components/AdmIcon'

/** Arabic counting: one, two (dual), three to ten (plural), eleven and up (singular, accusative). */
export function arCount(n: number, w: { one: string; two: string; few: string; many: string }): string {
  return n === 1 ? w.one : n === 2 ? w.two : n <= 10 ? `${n} ${w.few}` : `${n} ${w.many}`
}

/** "منذ 5 دقائق" from an ISO timestamp. */
export function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  const count = (n: number, one: string, two: string, few: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`
  if (minutes < 1) return 'الآن'
  if (minutes < 60) return `منذ ${count(minutes, 'دقيقة', 'دقيقتين', 'دقائق')}`
  if (minutes < 60 * 24) return `منذ ${count(Math.round(minutes / 60), 'ساعة', 'ساعتين', 'ساعات')}`
  return `منذ ${count(Math.round(minutes / 1440), 'يوم', 'يومين', 'أيام')}`
}

/** "منذ ساعتين" for the past, "خلال 5 ساعات" for a deadline still ahead. */
export function when(iso: string, now: number): string {
  const ahead = Date.parse(iso) - now
  if (ahead < 60_000) return ago(iso, now)
  return ago(new Date(now - ahead).toISOString(), now).replace('منذ', 'خلال')
}

/** The Qatar calendar day (UTC+3) of an ISO timestamp. */
export const qatarDay = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10)

export function dayLabel(d: string, now: Date): string {
  const today = qatarDay(now.toISOString()), yesterday = qatarDay(new Date(now.getTime() - 86_400_000).toISOString())
  if (d === today) return 'اليوم'
  if (d === yesterday) return 'أمس'
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('ar-QA-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
}

/** How each kind of notice looks: its icon, colour and how a group of them is counted. */
interface KindLook { icon: IconName; tone: string; one: string; two: string; few: string; many: string }
const KINDS: Record<string, KindLook> = {
  lost: { icon: 'pin', tone: 'red', one: 'معتمر تائه', two: 'معتمران تائهان', few: 'معتمرين تائهين', many: 'معتمرًا تائهًا' },
  'booking.created': { icon: 'people', tone: 'green', one: 'حجز جديد', two: 'حجزان جديدان', few: 'حجوزات جديدة', many: 'حجزًا جديدًا' },
  'document.uploaded': { icon: 'docs', tone: 'blue', one: 'مستند جديد', two: 'مستندان جديدان', few: 'مستندات جديدة', many: 'مستندًا جديدًا' },
  'document.reuploaded': { icon: 'upload', tone: 'blue', one: 'مستند أُعيد رفعه', two: 'مستندان أُعيد رفعهما', few: 'مستندات أُعيد رفعها', many: 'مستندًا أُعيد رفعه' },
  'booking.expired': { icon: 'clock', tone: 'amber', one: 'حجز انتهت مهلته', two: 'حجزان انتهت مهلتهما', few: 'حجوزات انتهت مهلتها', many: 'حجزًا انتهت مهلته' },
  'booking.cancelled': { icon: 'close', tone: 'red', one: 'حجز ملغى', two: 'حجزان ملغيان', few: 'حجوزات ملغاة', many: 'حجزًا ملغى' },
  'payment.recorded': { icon: 'money', tone: 'gold', one: 'دفعة مسجَّلة', two: 'دفعتان مسجَّلتان', few: 'دفعات مسجَّلة', many: 'دفعةً مسجَّلة' },
  'referral.booked': { icon: 'heart', tone: 'rose', one: 'حجز بدعوة', two: 'حجزان بدعوة', few: 'حجوزات بدعوة', many: 'حجزًا بدعوة' },
  'quote.submitted': { icon: 'quote', tone: 'violet', one: 'انطباع جديد', two: 'انطباعان جديدان', few: 'انطباعات جديدة', many: 'انطباعًا جديدًا' },
}
/** Task kinds that have their own look beyond TaskCard's table: a transfer receipt (ADR-010). */
export const TASK_LOOK = {
  receipt: { icon: 'money' as IconName, tone: 'gold', label: 'إيصال تحويل للمراجعة', open: 'افتح الإيصال', review: 'الحجز · الدفع' },
}
const FALLBACK: KindLook = { icon: 'bell', tone: 'green', one: 'إشعار', two: 'إشعاران', few: 'إشعارات', many: 'إشعارًا' }
export const kindLook = (kind: string): KindLook => KINDS[kind] ?? FALLBACK

/** Where a notice leads: the booking, on the tab its news is about. */
export function noticeHref(kind: string, bookingId: string): string {
  const base = `/admin/bookings/${encodeURIComponent(bookingId)}`
  if (kind === 'document.uploaded' || kind === 'document.reuploaded') return `${base}?tab=docs`
  if (kind === 'payment.recorded') return `${base}?tab=pay`
  return base
}

/** A notice's line: a new document says so before its own text. */
export const noticeText = (kind: string, text: string) => kind === 'document.uploaded' ? `مستند جديد: ${text}` : text

/** A phone number as wa.me wants it: digits only, a local Qatari number with 974 in front. */
export function waPhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 8) d = `974${d}`
  return d.length >= 8 ? d : null
}
