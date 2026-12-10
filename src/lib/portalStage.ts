import type { BookingStatus } from './admin'
import type { DocumentKind } from './documents'
import { dayLabel, money } from './format'
import type { Service } from './rules'

/**
 * The one hero card on «حجزي» (ADR-010): where the booking stands and the single thing to do next.
 * Pure: the page gathers the facts, this decides. Rules, first match wins:
 *   cancelled/expired → cancelled · receipt under review → review · trip under way → during ·
 *   ≤7 days before departure → travel_week · after return → pay if money is still owed, else after ·
 *   documents missing or unclear once a deposit is made (or nothing is owed) → docs · money owed → pay ·
 *   documents missing → docs · a campaign visa not issued yet → visa · else ready.
 * Visa-only bookings do not travel with the campaign, so they never get travel_week or during.
 */

export type StageKind = 'cancelled' | 'review' | 'pay' | 'docs' | 'visa' | 'travel_week' | 'during' | 'after' | 'ready'
export type StageTone = 'action' | 'ok' | 'info'
export type VisaStatus = 'none' | 'applied' | 'issued' | 'rejected'

export interface StageLink { label: string; href: string }
export interface Stage {
  kind: StageKind
  tone: StageTone
  /** A short line above the title («خطوتك التالية», «اليوم 3 من 6»). */
  eyebrow: string
  title: string
  subtitle: string
  cta: StageLink | null
  secondary: StageLink | null
  /** Label/value pairs shown under the subtitle (bus, hotel, room…). */
  facts: { label: string; value: string }[]
  /** ISO moment to count down to (travel week, when the bus time is known). */
  countdownTo: string | null
  /** Per-person visa chips, for the visa stage. */
  visas: VisaChip[]
}

export interface StageInput {
  status: BookingStatus
  service: Service
  paid: number
  remaining: number | null
  /** The payment deadline while nothing is paid (ISO). */
  holdUntil: string | null
  departDate: string
  returnDate: string
  /** Today in Qatar, YYYY-MM-DD. */
  today: string
  /** Documents still needed, in booking order. An unclear one has to be sent again. */
  missing: { name: string; kind: DocumentKind; unclear: boolean }[]
  /** One entry per pilgrim whose visa the campaign gets (visaNeed === 'campaign'). */
  visas: { name: string; status: VisaStatus }[]
  /** What the signed-in traveller needs on the road; any field may be unknown. */
  trip?: {
    bus?: number | null; time?: string | null; meeting?: string | null; mapUrl?: string | null
    supervisor?: { name: string; phone: string } | null
    city?: 'makkah' | 'madinah' | null; hotel?: string | null; room?: string | null
  }
  /** The one after-trip ask the home shows (a quote, a review, an invitation), as the hero's words and button. */
  ask?: (StageLink & { title?: string; text?: string }) | null
}

/** Every word of the hero in one place (Phase 2 adds English and Urdu beside it). */
export const STAGE_WORDS = {
  next: 'خطوتك التالية',
  cancelled: { eyebrow: 'حجز مغلق', cancelled: 'هذا الحجز ملغي', expired: 'انتهت مهلة الدفع', text: 'تواصل معنا إن أردت إعادة الحجز أو للاستفسار.', cta: 'تواصل معنا' },
  review: { eyebrow: 'استلمنا إيصالك', title: 'نراجع إيصالك', text: 'نتأكد من التحويل ونبلغك حين يتأكد حجزك. لا تحتاج إلى فعل شيء الآن.' },
  pay: {
    first: (n: number) => `ادفع لتثبيت مقعدك: ${money(n)} ريال`, rest: (n: number) => `ادفع الباقي: ${money(n)} ريال`,
    held: 'مقعدك ثابت بالعربون. أكمل الباقي قبل السفر.', open: 'ادفع عربونًا أو المبلغ كله ليثبت مقعدك.',
    until: (when: string) => `مقعدك محجوز مؤقتًا حتى ${when}.`, cta: 'طريقة الدفع',
  },
  docs: { redo: (what: string, who: string) => `أعد رفع ${what} لـ ${who}`, send: (what: string, who: string) => `ارفع ${what} لـ ${who}`, more: (n: number) => (n === 1 ? 'وصورة أخرى بعدها.' : n === 2 ? 'وصورتان أخريان بعدها.' : `و${n} صور أخرى بعدها.`), text: 'صوّرها بجوالك الآن، ونراجعها نحن.', cta: 'ارفع الآن' },
  visa: { eyebrow: 'التأشيرة', waiting: 'التأشيرة قيد الإجراء', rejected: 'التأشيرة تحتاج تواصلًا معنا', text: 'نبلغك على واتساب حين تصدر. تتابعها هنا لكل فرد.', cta: 'تواصل معنا' },
  travel: {
    tomorrow: 'الرحلة غدًا', days: (n: number) => `باقي ${n} ${n === 2 ? 'يومان' : n <= 10 ? 'أيام' : 'يومًا'} على الرحلة`,
    bus: (no: number, time: string | null | undefined) => `تتحرك الحافلة ${no}${time ? ` الساعة ${time}` : ''}`, noBus: 'تُحدَّد الحافلة قبل السفر ويبلغك المشرف',
    meet: 'مكان التجمع', busLabel: 'الحافلة', timeLabel: 'الساعة', map: 'افتح الخريطة', wallet: 'افتح حافظتي',
  },
  during: {
    day: (d: number, of: number) => `اليوم ${d} من ${of}`, makkah: 'أنت في مكة المكرمة', madinah: 'أنت في المدينة المنورة', any: 'تقبّل الله منك',
    hotel: 'الفندق', room: 'الغرفة', text: 'مشرف الحافلة معك طوال الرحلة.', call: (name: string) => `اتصل بالمشرف${name ? ` ${name}` : ''}`, map: 'الفندق على الخريطة', companion: 'افتح رفيق العمرة',
  },
  after: { eyebrow: 'حمدًا لله على السلامة', visaOnly: 'تقبّل الله منك', title: 'شاركنا رأيك في رحلتك', text: 'رأيك يعيننا على خدمتك، ويعين غيرك على الاختيار عن معرفة.', none: 'نراك في رحلتك القادمة بإذن الله', noneText: 'أوراقك وإيصالاتك محفوظة في حافظتك.' },
  ready: { eyebrow: 'حجزك جاهز', title: 'كل شيء جاهز', see: (day: string) => `نراك ${day} في مقر الحملة بإذن الله.`, visaOnly: 'تأشيرتك جاهزة في حافظتك.', cta: 'افتح حافظتي' },
} as const

const DOC_WORDS: Record<DocumentKind, string> = { passport: 'صورة الجواز', residence: 'صورة الإقامة', photo: 'الصورة الشخصية', visa: 'صورة التأشيرة' }

/** The visa chip for one person: «لم تُقدَّم» → «قُدّمت» → «صدرت» (or «رُفضت — تواصل معنا»). */
export interface VisaChip { name: string; status: VisaStatus; label: string; tone: StageTone }
export const VISA_WORDS: Record<VisaStatus, { label: string; tone: StageTone }> = {
  none: { label: 'لم تُقدَّم', tone: 'info' },
  applied: { label: 'قُدّمت', tone: 'info' },
  issued: { label: 'صدرت', tone: 'ok' },
  rejected: { label: 'رُفضت — تواصل معنا', tone: 'action' },
}
export function visaChip(name: string, status: VisaStatus): VisaChip {
  const w = VISA_WORDS[status] ?? VISA_WORDS.none
  return { name, status, label: w.label, tone: w.tone }
}
/** The steps a visa moves through, for the timeline: each one done, current, or still to come. */
export function visaSteps(status: VisaStatus): { label: string; state: 'done' | 'now' | 'todo' | 'failed' }[] {
  const at = status === 'none' ? 0 : status === 'applied' ? 1 : 2
  return [
    { label: 'البيانات', state: at > 0 ? 'done' : 'now' },
    { label: 'قُدّمت', state: at > 1 ? 'done' : at === 1 ? 'now' : 'todo' },
    { label: status === 'rejected' ? 'رُفضت' : 'صدرت', state: status === 'rejected' ? 'failed' : status === 'issued' ? 'done' : 'todo' },
  ]
}

const DAY = 86_400_000
const dayNo = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY

/** Where the trip stands on a Qatar date: days before it, day N of M during it (return day included), or after. */
export function tripMoment(departDate: string, returnDate: string, today: string): { phase: 'before'; days: number } | { phase: 'during'; day: number; of: number } | { phase: 'after' } {
  const d = dayNo(today) - dayNo(departDate)
  const of = Math.max(1, dayNo(returnDate || departDate) - dayNo(departDate) + 1)
  if (d < 0) return { phase: 'before', days: -d }
  if (d < of) return { phase: 'during', day: d + 1, of }
  return { phase: 'after' }
}

/** A deadline as Qatar words: «الجمعة 18 ديسمبر، 14:30». */
function qatarWhen(iso: string): string {
  const at = new Date(Date.parse(iso) + 3 * 3600_000).toISOString()
  return `${dayLabel(at.slice(0, 10))}، ${at.slice(11, 16)}`
}

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function stage(kind: StageKind, tone: StageTone, eyebrow: string, title: string, subtitle: string, more: Partial<Stage> = {}): Stage {
  return { kind, tone, eyebrow, title, subtitle, cta: null, secondary: null, facts: [], countdownTo: null, visas: [], ...more }
}

export function stageOf(b: StageInput): Stage {
  const W = STAGE_WORDS
  if (b.status === 'cancelled' || b.status === 'expired') {
    return stage('cancelled', 'info', W.cancelled.eyebrow, b.status === 'expired' ? W.cancelled.expired : W.cancelled.cancelled, W.cancelled.text, { cta: { label: W.cancelled.cta, href: '/portal/help' } })
  }
  if (b.status === 'review') return stage('review', 'info', W.review.eyebrow, W.review.title, W.review.text)

  const moment = tripMoment(b.departDate, b.returnDate, b.today)
  const travels = b.service !== 'visa_only'
  const t = b.trip ?? {}

  if (travels && moment.phase === 'during') {
    const title = t.city === 'makkah' ? W.during.makkah : t.city === 'madinah' ? W.during.madinah : W.during.any
    const facts = [
      ...(t.hotel ? [{ label: W.during.hotel, value: t.hotel }] : []),
      ...(t.room ? [{ label: W.during.room, value: t.room }] : []),
    ]
    return stage('during', 'ok', W.during.day(moment.day, moment.of), title, W.during.text, {
      facts,
      cta: t.supervisor?.phone ? { label: W.during.call(t.supervisor.name), href: tel(t.supervisor.phone) } : { label: W.during.companion, href: '/guide/umrah' },
      secondary: t.hotel ? { label: W.during.map, href: `https://maps.google.com/?q=${encodeURIComponent(t.hotel)}` } : null,
    })
  }

  if (travels && moment.phase === 'before' && moment.days <= 7) {
    const time = t.time && TIME.test(t.time) ? t.time : null
    const facts = [
      ...(t.meeting ? [{ label: W.travel.meet, value: t.meeting }] : []),
      ...(t.bus ? [{ label: W.travel.busLabel, value: String(t.bus) }] : []),
      ...(time ? [{ label: W.travel.timeLabel, value: time }] : []),
    ]
    return stage('travel_week', 'ok', moment.days === 1 ? W.travel.tomorrow : W.travel.days(moment.days),
      t.bus ? W.travel.bus(t.bus, time) : dayLabel(b.departDate), t.bus ? dayLabel(b.departDate) : W.travel.noBus, {
        facts,
        countdownTo: time ? `${b.departDate}T${time}:00+03:00` : null,
        cta: t.mapUrl ? { label: W.travel.map, href: t.mapUrl } : { label: W.travel.wallet, href: '/portal/wallet' },
        secondary: t.mapUrl ? { label: W.travel.wallet, href: '/portal/wallet' } : null,
      })
  }

  const owed = b.remaining != null && b.remaining > 0
  const pay = (): Stage => stage('pay', 'action', W.next, b.paid > 0 ? W.pay.rest(b.remaining!) : W.pay.first(b.remaining!),
    b.paid > 0 ? W.pay.held : b.holdUntil ? W.pay.until(qatarWhen(b.holdUntil)) : W.pay.open, { cta: { label: W.pay.cta, href: '/pay' } })

  if (moment.phase === 'after') {
    if (owed) return pay()
    const ask = b.ask
    return stage('after', 'ok', travels ? W.after.eyebrow : W.after.visaOnly,
      ask ? ask.title ?? W.after.title : W.after.none, ask ? ask.text ?? W.after.text : W.after.noneText,
      { cta: ask ? { label: ask.label, href: ask.href } : null })
  }

  const docs = (): Stage => {
    const first = b.missing.find((m) => m.unclear) ?? b.missing[0]
    const rest = b.missing.length - 1
    return stage('docs', 'action', W.next, (first.unclear ? W.docs.redo : W.docs.send)(DOC_WORDS[first.kind], first.name),
      rest > 0 ? `${W.docs.text} ${W.docs.more(rest)}` : W.docs.text, { cta: { label: W.docs.cta, href: '/portal/wallet#docs' } })
  }
  // A deposit fixes the seat, so the documents the visa needs come before the rest of the money.
  if (b.missing.length && (b.paid > 0 || !owed)) return docs()
  if (owed) return pay()

  const waiting = b.visas.filter((v) => v.status !== 'issued')
  if (waiting.length) {
    const rejected = waiting.some((v) => v.status === 'rejected')
    return stage('visa', rejected ? 'action' : 'info', W.visa.eyebrow, rejected ? W.visa.rejected : W.visa.waiting, W.visa.text, {
      visas: b.visas.map((v) => visaChip(v.name, v.status)),
      cta: rejected ? { label: W.visa.cta, href: '/portal/help' } : null,
    })
  }

  return stage('ready', 'ok', W.ready.eyebrow, W.ready.title, travels ? W.ready.see(dayLabel(b.departDate)) : W.ready.visaOnly, { cta: { label: W.ready.cta, href: '/portal/wallet' } })
}
