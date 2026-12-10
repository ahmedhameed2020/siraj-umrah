import { loadDocument } from '@/lib/documents'
import { getDb, getEnv } from '@/lib/env'
import { getStaff } from '@/lib/session'

/** Pilgrim documents are served only here, only to signed-in staff, and never cached. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return new Response('Not found', { status: 404 })
  const file = await loadDocument(db, (await getEnv()).DOCS, (await params).id)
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
