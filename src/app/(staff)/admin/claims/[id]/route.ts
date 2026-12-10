import { loadClaimFile } from '@/lib/claims'
import { getDb, getEnv } from '@/lib/env'
import { getStaff } from '@/lib/session'

/** A pilgrim's transfer receipt (ADR-010): money, so shown only to a signed-in admin, inline, never cached. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change || staff.role !== 'admin') return new Response('Not found', { status: 404 })
  const file = await loadClaimFile(db, (await getEnv()).DOCS, (await params).id)
  if (!file) return new Response('Not found', { status: 404 })
  return new Response(file.body, {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'X-Robots-Tag': 'noindex',
    },
  })
}
