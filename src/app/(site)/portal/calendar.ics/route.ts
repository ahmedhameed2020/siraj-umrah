import { getDb } from '@/lib/env'
import { tripCalendar } from '@/lib/calendar'
import { getPilgrimBooking } from '@/lib/session'
import { getLocale } from '@/i18n/server'

export const dynamic = 'force-dynamic'

/** ADR-013: the signed-in pilgrim's trip as an .ics file, with alarms the phone's calendar keeps by itself. */
export async function GET() {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) return new Response(null, { status: 303, headers: { Location: '/login' } })
  const ics = await tripCalendar(db, bookingId, await getLocale(), new Date())
  if (!ics) return new Response('Not found', { status: 404 })
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      // inline: the iPhone opens it straight into «Add to Calendar» instead of saving a file.
      'Content-Disposition': 'inline; filename="siraj-trip.ics"',
      'Cache-Control': 'private, no-store',
    },
  })
}
