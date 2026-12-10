/**
 * Dates, money and numbers for the pilgrim side, per locale (ADR-011). Pure Intl, Qatar time, Latin digits.
 * Use these on pilgrim/visitor screens instead of the Arabic-only helpers in src/lib/format.ts
 * (dayLabel, dateRange, sinceLabel, money…), which stay for the staff panel and the Arabic papers.
 *
 * Inputs: a `YYYY-MM-DD` day is read as that calendar day (no time-zone shift); anything else as an instant.
 */
import { intlTag, type Locale } from './config'

const TZ = 'Asia/Qatar'
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A calendar day (YYYY-MM-DD) is pinned at noon UTC so it is the same day in Qatar; instants pass through. */
function toDate(value: string | Date): Date {
  if (value instanceof Date) return value
  return DAY.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value)
}

/** «18 ديسمبر 2026» / «18 December 2026» / «18 دسمبر 2026». Pass Intl options to change the parts. */
export function fmtDate(locale: Locale, value: string | Date, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  return new Intl.DateTimeFormat(intlTag(locale), { timeZone: TZ, ...options }).format(toDate(value))
}

/** A day with its weekday and no year: «الجمعة 18 ديسمبر» / «Friday 18 December» / «جمعہ 18 دسمبر». */
export function fmtDay(locale: Locale, value: string | Date): string {
  return fmtDate(locale, value, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/[،,]/, '')
}

/** A time of day in Qatar, 12-hour in every language: «9:30 م» / «9:30 pm». */
export function fmtTime(locale: Locale, value: string | Date): string {
  return new Intl.DateTimeFormat(intlTag(locale), { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(toDate(value))
}

/** «18 – 28 ديسمبر 2026»; both ends in full when months or years differ. */
export function fmtRange(locale: Locale, from: string | Date, to: string | Date): string {
  const f = new Intl.DateTimeFormat(intlTag(locale), { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' })
  return f.formatRange(toDate(from), toDate(to))
}

export function fmtNumber(locale: Locale, n: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlTag(locale), options).format(n)
}

/** The currency word: «ريال» in Arabic, «ریال» in Urdu, «QAR» in English. */
export const CURRENCY: Record<Locale, string> = { ar: 'ريال', en: 'QAR', ur: 'ریال' }

/** «1,250 ريال» / «QAR 1,250» / «1,250 ریال». Whole riyals; fractions are shown only when present. */
export function fmtMoney(locale: Locale, amount: number): string {
  const n = fmtNumber(locale, amount, { maximumFractionDigits: 2 })
  return locale === 'en' ? `${CURRENCY.en} ${n}` : `${n} ${CURRENCY[locale]}`
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['minute', 60], ['hour', 24], ['day', 30], ['month', 12], ['year', Infinity]]

/**
 * How long ago (or until) `value` is from `now`: «منذ 3 ساعات» / «3 hours ago» / «3 گھنٹے پہلے»; «now» under a minute.
 * Replaces sinceLabel/ago on pilgrim surfaces.
 */
export function relTime(locale: Locale, value: string | Date, now: Date): string {
  const rtf = new Intl.RelativeTimeFormat(intlTag(locale), { numeric: 'auto' })
  let amount = (toDate(value).getTime() - now.getTime()) / 60_000
  if (Math.abs(amount) < 1) return rtf.format(0, 'second')
  for (const [unit, size] of UNITS) {
    if (Math.abs(amount) < size) return rtf.format(Math.round(amount), unit)
    amount /= size
  }
  return rtf.format(Math.round(amount), 'year')
}

/** All helpers bound to one locale: what `getTr()` and `useT()` hand out as `fmt`. */
export function formatters(locale: Locale) {
  return {
    date: (value: string | Date, options?: Intl.DateTimeFormatOptions) => fmtDate(locale, value, options),
    day: (value: string | Date) => fmtDay(locale, value),
    time: (value: string | Date) => fmtTime(locale, value),
    range: (from: string | Date, to: string | Date) => fmtRange(locale, from, to),
    number: (n: number, options?: Intl.NumberFormatOptions) => fmtNumber(locale, n, options),
    money: (amount: number) => fmtMoney(locale, amount),
    rel: (value: string | Date, now: Date = new Date()) => relTime(locale, value, now),
  }
}
export type Formatters = ReturnType<typeof formatters>
