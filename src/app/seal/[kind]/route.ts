import { getDb, getEnv } from '@/lib/env'
import { loadSeal, type SealKind } from '@/lib/seal'
import { getPilgrimBooking, getStaff } from '@/lib/session'

/** The office signature or stamp, for the papers on screen: signed-in staff or a signed-in pilgrim only. */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!(staff && !staff.must_change) && !(await getPilgrimBooking(db))) return new Response('Not found', { status: 404 })
  const file = await loadSeal(db, (await getEnv()).DOCS, (await params).kind as SealKind)
  if (!file) return new Response('Not found', { status: 404 })
  return new Response(file.body, {
    headers: {
      'Content-Type': file.contentType, 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Robots-Tag': 'noindex',
    },
  })
}
