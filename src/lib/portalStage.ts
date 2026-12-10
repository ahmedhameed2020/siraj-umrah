import type { BookingStatus } from './admin'
import type { DocumentKind } from './documents'
import { DICTS } from '@/i18n/dict'
import { formatters, type Formatters } from '@/i18n/format'
import { makeT, type TFunction } from '@/i18n/t'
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

/**
 * The words come from the `portal` dictionary (ADR-011) through `tr`, so the same rules serve every language.
 * Without one, Arabic: the source of truth, and what the tests read.
 */
export interface StageTr { t: TFunction; fmt: Formatters }
const AR: StageTr = { t: makeT('ar', DICTS.ar), fmt: formatters('ar') }

/** The visa chip for one person: «لم تُقدَّم» → «قُدّمت» → «صدرت» (or «رُفضت — تواصل معنا»). */
export interface VisaChip { name: string; status: VisaStatus; label: string; tone: StageTone }
const VISA_TONE: Record<VisaStatus, StageTone> = { none: 'info', applied: 'info', issued: 'ok', rejected: 'action' }
export function visaChip(name: string, status: VisaStatus, t: TFunction = AR.t): VisaChip {
  const s: VisaStatus = status in VISA_TONE ? status : 'none'
  return { name, status, label: t(`portal.visa.chip.${s}`), tone: VISA_TONE[s] }
}
/** The steps a visa moves through, for the timeline: each one done, current, or still to come. */
export function visaSteps(status: VisaStatus, t: TFunction = AR.t): { label: string; state: 'done' | 'now' | 'todo' | 'failed' }[] {
  const at = status === 'none' ? 0 : status === 'applied' ? 1 : 2
  return [
    { label: t('portal.visa.steps.data'), state: at > 0 ? 'done' : 'now' },
    { label: t('portal.visa.steps.applied'), state: at > 1 ? 'done' : at === 1 ? 'now' : 'todo' },
    { label: t(status === 'rejected' ? 'portal.visa.steps.rejected' : 'portal.visa.steps.issued'), state: status === 'rejected' ? 'failed' : status === 'issued' ? 'done' : 'todo' },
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

/** A deadline in Qatar: its day in words and the 24-hour time, «الجمعة 18 ديسمبر» + «14:30». */
function qatarWhen(iso: string, fmt: Formatters): { day: string; time: string } {
  const at = new Date(Date.parse(iso) + 3 * 3600_000).toISOString()
  return { day: fmt.day(at.slice(0, 10)), time: at.slice(11, 16) }
}

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function stage(kind: StageKind, tone: StageTone, eyebrow: string, title: string, subtitle: string, more: Partial<Stage> = {}): Stage {
  return { kind, tone, eyebrow, title, subtitle, cta: null, secondary: null, facts: [], countdownTo: null, visas: [], ...more }
}

export function stageOf(b: StageInput, tr: StageTr = AR): Stage {
  const { t, fmt } = tr
  if (b.status === 'cancelled' || b.status === 'expired') {
    return stage('cancelled', 'info', t('portal.stage.cancelled.eyebrow'), t(b.status === 'expired' ? 'portal.stage.cancelled.expired' : 'portal.stage.cancelled.cancelled'),
      t('portal.stage.cancelled.text'), { cta: { label: t('portal.stage.cancelled.cta'), href: '/portal/help' } })
  }
  if (b.status === 'review') return stage('review', 'info', t('portal.stage.review.eyebrow'), t('portal.stage.review.title'), t('portal.stage.review.text'))

  const moment = tripMoment(b.departDate, b.returnDate, b.today)
  const travels = b.service !== 'visa_only'
  const trip = b.trip ?? {}

  if (travels && moment.phase === 'during') {
    const title = t(trip.city === 'makkah' ? 'portal.stage.during.makkah' : trip.city === 'madinah' ? 'portal.stage.during.madinah' : 'portal.stage.during.any')
    const facts = [
      ...(trip.hotel ? [{ label: t('portal.stage.during.hotel'), value: trip.hotel }] : []),
      ...(trip.room ? [{ label: t('portal.stage.during.room'), value: trip.room }] : []),
    ]
    const sup = trip.supervisor
    return stage('during', 'ok', t('portal.stage.during.day', { day: moment.day, of: moment.of }), title, t('portal.stage.during.text'), {
      facts,
      cta: sup?.phone
        ? { label: sup.name ? t('portal.stage.during.callNamed', { name: sup.name }) : t('portal.stage.during.call'), href: tel(sup.phone) }
        : { label: t('portal.stage.during.companion'), href: '/guide/umrah' },
      secondary: trip.hotel ? { label: t('portal.stage.during.map'), href: `https://maps.google.com/?q=${encodeURIComponent(trip.hotel)}` } : null,
    })
  }

  if (travels && moment.phase === 'before' && moment.days <= 7) {
    const time = trip.time && TIME.test(trip.time) ? trip.time : null
    const facts = [
      ...(trip.meeting ? [{ label: t('portal.stage.travel.meet'), value: trip.meeting }] : []),
      ...(trip.bus ? [{ label: t('portal.stage.travel.busLabel'), value: String(trip.bus) }] : []),
      ...(time ? [{ label: t('portal.stage.travel.timeLabel'), value: time }] : []),
    ]
    const wallet = { label: t('portal.stage.travel.wallet'), href: '/portal/wallet' }
    const busLine = trip.bus ? (time ? t('portal.stage.travel.busAt', { no: String(trip.bus), time }) : t('portal.stage.travel.bus', { no: String(trip.bus) })) : null
    return stage('travel_week', 'ok', moment.days === 1 ? t('portal.stage.travel.tomorrow') : t('portal.stage.travel.days', { count: moment.days }),
      busLine ?? fmt.day(b.departDate), busLine ? fmt.day(b.departDate) : t('portal.stage.travel.noBus'), {
        facts,
        countdownTo: time ? `${b.departDate}T${time}:00+03:00` : null,
        cta: trip.mapUrl ? { label: t('portal.stage.travel.map'), href: trip.mapUrl } : wallet,
        secondary: trip.mapUrl ? wallet : null,
      })
  }

  const owed = b.remaining != null && b.remaining > 0
  const pay = (): Stage => {
    const amount = fmt.money(b.remaining!)
    return stage('pay', 'action', t('portal.stage.next'), b.paid > 0 ? t('portal.stage.pay.rest', { amount }) : t('portal.stage.pay.first', { amount }),
      b.paid > 0 ? t('portal.stage.pay.held') : b.holdUntil ? t('portal.stage.pay.until', qatarWhen(b.holdUntil, fmt)) : t('portal.stage.pay.open'),
      { cta: { label: t('portal.stage.pay.cta'), href: '/pay' } })
  }

  if (moment.phase === 'after') {
    if (owed) return pay()
    const ask = b.ask
    return stage('after', 'ok', t(travels ? 'portal.stage.after.eyebrow' : 'portal.stage.after.visaOnly'),
      ask ? ask.title ?? t('portal.stage.after.title') : t('portal.stage.after.none'), ask ? ask.text ?? t('portal.stage.after.text') : t('portal.stage.after.noneText'),
      { cta: ask ? { label: ask.label, href: ask.href } : null })
  }

  const docs = (): Stage => {
    const first = b.missing.find((m) => m.unclear) ?? b.missing[0]
    const rest = b.missing.length - 1
    const vars = { what: t(`portal.stage.docs.kind.${first.kind}`), who: first.name }
    const text = t('portal.stage.docs.text')
    return stage('docs', 'action', t('portal.stage.next'), first.unclear ? t('portal.stage.docs.redo', vars) : t('portal.stage.docs.send', vars),
      rest > 0 ? `${text} ${t('portal.stage.docs.more', { count: rest })}` : text, { cta: { label: t('portal.stage.docs.cta'), href: '/portal/wallet#docs' } })
  }
  // A deposit fixes the seat, so the documents the visa needs come before the rest of the money.
  if (b.missing.length && (b.paid > 0 || !owed)) return docs()
  if (owed) return pay()

  const waiting = b.visas.filter((v) => v.status !== 'issued')
  if (waiting.length) {
    const rejected = waiting.some((v) => v.status === 'rejected')
    return stage('visa', rejected ? 'action' : 'info', t('portal.stage.visa.eyebrow'), t(rejected ? 'portal.stage.visa.rejected' : 'portal.stage.visa.waiting'), t('portal.stage.visa.text'), {
      visas: b.visas.map((v) => visaChip(v.name, v.status, t)),
      cta: rejected ? { label: t('portal.stage.visa.cta'), href: '/portal/help' } : null,
    })
  }

  return stage('ready', 'ok', t('portal.stage.ready.eyebrow'), t('portal.stage.ready.title'),
    travels ? t('portal.stage.ready.see', { day: fmt.day(b.departDate) }) : t('portal.stage.ready.visaOnly'), { cta: { label: t('portal.stage.ready.cta'), href: '/portal/wallet' } })
}
