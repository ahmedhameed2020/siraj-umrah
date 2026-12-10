import { getDb } from '@/lib/env'
import { getSettings } from '@/lib/trips'

/**
 * The campaign's phone, for the offline page (public/offline.html). The service worker saves this answer, so a pilgrim
 * with no connection still sees the number the owner set in the settings centre, never a hard-coded one.
 */
export async function GET() {
  const s = await getSettings(await getDb())
  const phone = (s.phone ?? '').trim()
  return Response.json({ phone, tel: phone.replace(/[^\d+]/g, ''), whatsapp: phone.replace(/\D/g, '') },
    { headers: { 'Cache-Control': 'public, max-age=300' } })
}
