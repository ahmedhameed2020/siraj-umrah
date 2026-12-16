import { getDb } from '@/lib/env'
import { getPortal } from '@/lib/portal'
import { canReportLost } from '@/lib/lost'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getWallet, meetingText } from '@/lib/wallet'

/**
 * The signed-in pilgrim's trip at a glance, for the guide's «رحلتي» card: bus, hotels and the supervisor to call.
 * It speaks for the traveller holding the phone (the one who signed in; the lead for older sessions), and says
 * whether the trip is under way so the guide's «أنا تهت» can open the portal's «تُهت؟» instead.
 * The service worker keeps it with the wallet (same rules: removed on sign-out), so it shows without a connection.
 */
export async function GET() {
  const db = await getDb()
  const session = await getPilgrimSession(db)
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!session) return Response.json({ signedIn: false }, { headers })
  const now = new Date()
  const [portal, wallet, lost, settings] = await Promise.all([getPortal(db, session.bookingId), getWallet(db, session.bookingId), canReportLost(db, session.bookingId, now), getSettings(db)])
  if (!portal) return Response.json({ signedIn: false }, { headers })
  const me = wallet.pilgrims.find((p) => p.id === session.pilgrimId) ?? wallet.pilgrims[0]
  const withSupervisor = me?.bus?.supervisor_phone ? me : wallet.pilgrims.find((p) => p.bus?.supervisor_phone)
  return Response.json({
    signedIn: true,
    name: me?.name_ar ?? '',
    number: portal.number,
    trip: portal.trip,
    during: lost.ok,
    bus: me?.bus ? { no: me.bus.no, seat: me.bus.seat, time: me.bus.depart_time } : null,
    meeting: meetingText(settings.meeting_point, '') || null,
    makkah: me?.makkah ?? null,
    madinah: me?.madinah ?? null,
    supervisor: withSupervisor?.bus ? { name: withSupervisor.bus.supervisor_name, phone: withSupervisor.bus.supervisor_phone } : null,
  }, { headers })
}
