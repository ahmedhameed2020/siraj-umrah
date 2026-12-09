import { getDb } from '@/lib/env'
import { getPortal } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getWallet } from '@/lib/wallet'

/**
 * The signed-in pilgrim's trip at a glance, for the guide's «رحلتي» card: bus, hotels and the supervisor to call.
 * The service worker keeps it with the wallet (same rules: removed on sign-out), so it shows without a connection.
 */
export async function GET() {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!bookingId) return Response.json({ signedIn: false }, { headers })
  const [portal, wallet] = await Promise.all([getPortal(db, bookingId), getWallet(db, bookingId)])
  if (!portal) return Response.json({ signedIn: false }, { headers })
  const lead = wallet.pilgrims[0]
  const withSupervisor = wallet.pilgrims.find((p) => p.bus?.supervisor_phone)
  return Response.json({
    signedIn: true,
    name: lead?.name_ar ?? '',
    number: portal.number,
    trip: portal.trip,
    bus: lead?.bus ? { no: lead.bus.no, seat: lead.bus.seat, time: lead.bus.depart_time } : null,
    makkah: lead?.makkah ?? null,
    madinah: lead?.madinah ?? null,
    supervisor: withSupervisor?.bus ? { name: withSupervisor.bus.supervisor_name, phone: withSupervisor.bus.supervisor_phone } : null,
  }, { headers })
}
