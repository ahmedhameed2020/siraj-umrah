import type { Db } from './db'
import { pushT } from './push'
import { SEAT_HOLDING } from './trips'
import type { Locale } from '@/i18n/config'

/**
 * ADR-013: the trip as an iCalendar file. One all-day event for the whole trip (alarm at 09:00 three days before)
 * and, when the lead's bus has a time, the bus departure (alarms the day before and two hours before).
 * The phone's calendar keeps these alarms itself, so they work with notices off or the app removed.
 */

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const ymd = (iso: string) => iso.replace(/-/g, '')
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** Lines longer than 75 octets are folded, as the format asks. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const out: string[] = []
  let cur = ''
  let len = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0 }
    cur += ch; len += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

type Facts = { number: string; name: string; depart_date: string; return_date: string; bus_no: number | null; depart_time: string | null }

async function factsOf(db: Db, bookingId: string): Promise<Facts | null> {
  return db.first<{ number: string; name: string; depart_date: string; return_date: string; bus_no: number | null; depart_time: string | null }>(
    `SELECT b.number, t.name, t.depart_date, t.return_date, p.bus_no, bu.depart_time
     FROM bookings b JOIN trips t ON t.id = b.trip_id
     LEFT JOIN pilgrims p ON p.booking_id = b.id AND p.is_lead = 1
     LEFT JOIN buses bu ON bu.trip_id = b.trip_id AND bu.no = p.bus_no
     WHERE b.id = ? AND b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`, bookingId)
}

/**
 * Android browsers only download an .ics file; Google Calendar's "add event" link opens the calendar app instead.
 * One event: the bus departure when it has a time (the moment that matters, in Qatar time), else the whole trip.
 */
export async function googleCalendarUrl(db: Db, bookingId: string, locale: Locale): Promise<string | null> {
  const r = await factsOf(db, bookingId)
  if (!r) return null
  const { t } = pushT(locale)
  const trip = t('portal.calendar.trip', { name: r.name })
  const m = r.bus_no && r.depart_time ? TIME.exec(r.depart_time.trim()) : null
  const q = new URLSearchParams({ action: 'TEMPLATE', ctz: 'Asia/Qatar' })
  if (m) {
    const start = `${ymd(r.depart_date)}T${m[1]}${m[2]}00`
    const endMin = Number(m[1]) * 60 + Number(m[2]) + 30
    const end = endMin < 24 * 60 ? `${ymd(r.depart_date)}T${String(Math.floor(endMin / 60)).padStart(2, '0')}${String(endMin % 60).padStart(2, '0')}00` : `${ymd(r.depart_date)}T235900`
    q.set('text', `${t('portal.calendar.bus', { bus: String(r.bus_no) })} · ${trip}`)
    q.set('dates', `${start}/${end}`)
    q.set('details', `${t('portal.calendar.busNote')}\nhttps://sirajumrah.com/portal/wallet`)
  } else {
    q.set('text', trip)
    q.set('dates', `${ymd(r.depart_date)}/${ymd(nextDay(r.return_date))}`)
    q.set('details', 'https://sirajumrah.com/portal')
  }
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

export async function tripCalendar(db: Db, bookingId: string, locale: Locale, now: Date): Promise<string | null> {
  const r = await factsOf(db, bookingId)
  if (!r) return null
  const { t } = pushT(locale)
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//sirajumrah.com//trip//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:trip-${r.number}@sirajumrah.com`, `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${ymd(r.depart_date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(r.return_date))}`,
    `SUMMARY:${esc(t('portal.calendar.trip', { name: r.name }))}`,
    'URL:https://sirajumrah.com/portal',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t('portal.calendar.trip', { name: r.name }))}`, 'TRIGGER:-P2DT15H', 'END:VALARM',
    'END:VEVENT',
  ]
  const m = r.bus_no && r.depart_time ? TIME.exec(r.depart_time.trim()) : null
  if (m) {
    const start = new Date(Date.parse(`${r.depart_date}T${m[1]}:${m[2]}:00+03:00`))
    const title = esc(t('portal.calendar.bus', { bus: String(r.bus_no) }))
    lines.push(
      'BEGIN:VEVENT',
      `UID:bus-${r.number}@sirajumrah.com`, `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 30 * 60_000))}`,
      `SUMMARY:${title}`, `DESCRIPTION:${esc(t('portal.calendar.busNote'))}`,
      'URL:https://sirajumrah.com/portal/wallet',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:-P1D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:-PT2H', 'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
