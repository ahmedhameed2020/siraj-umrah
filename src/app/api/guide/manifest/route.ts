import { getGuide } from '@/content/guide'
import { getTr } from '@/i18n/server'
import { GUIDE_FONTS, guideManifest } from '@/lib/guide-offline'

export const dynamic = 'force-dynamic'
/**
 * What the phone must hold to open the guide without a connection, and which content version that is. The service
 * worker compares `version` with the copy it saved: a change (an approval, an edit, a withdrawal) replaces the copy.
 */
export async function GET() {
  const { locale } = await getTr()
  const own = getGuide(locale)
  return Response.json(guideManifest(own.records.length ? own : getGuide('ar'), locale, GUIDE_FONTS), { headers: { 'Cache-Control': 'no-store' } })
}
