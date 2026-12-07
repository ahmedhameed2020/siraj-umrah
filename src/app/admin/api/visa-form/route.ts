import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { can } from '@/lib/permissions'
import { getStaff } from '@/lib/session'
import { extensionBooking, extensionForm, extensionPilgrims, extensionTrips } from '@/lib/visaForm'

/**
 * Read-only data for the «سراج الحرمين» Chrome extension, which fills the Saudi e-visa form on ksavisa.sa.
 * Signed-in staff who may submit visas only. Nothing here changes anything.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } })

export async function GET(request: Request) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return json({ error: 'signed_out' }, 401)
  if (!(await featureState(db)).visaCentre) return json({ error: 'visa_centre_off' }, 403)
  if (!(await can(db, staff, 'visa.submit'))) return json({ error: 'forbidden' }, 403)
  const url = new URL(request.url)
  const pilgrim = url.searchParams.get('pilgrim')
  if (pilgrim) {
    const form = await extensionForm(db, pilgrim)
    return form ? json({ staff: staff.name, form }) : json({ error: 'not_found' }, 404)
  }
  const booking = url.searchParams.get('booking')
  if (booking) return json({ staff: staff.name, pilgrims: await extensionBooking(db, booking) })
  const trip = url.searchParams.get('trip')
  if (trip) return json({ staff: staff.name, pilgrims: await extensionPilgrims(db, trip) })
  return json({ staff: staff.name, trips: await extensionTrips(db) })
}
