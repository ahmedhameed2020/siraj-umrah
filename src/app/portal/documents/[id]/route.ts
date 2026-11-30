import { loadDocument } from '@/lib/documents'
import { getDb, getEnv } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { walletDocument } from '@/lib/wallet'

/** A pilgrim's own documents, for their wallet: only to the signed-in booking they belong to, and never cached. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  const id = (await params).id
  if (!bookingId || !(await walletDocument(db, bookingId, id))) return new Response('Not found', { status: 404 })
  const file = await loadDocument(db, (await getEnv()).DOCS, id)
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
