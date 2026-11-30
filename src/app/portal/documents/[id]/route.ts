import { loadDocument } from '@/lib/documents'
import { getDb, getEnv } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { downloadName, walletDocument } from '@/lib/wallet'
import type { DocumentKind } from '@/lib/documents'

/** A pilgrim's own documents, for their wallet: only to the signed-in booking they belong to, and never cached. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  const id = (await params).id
  if (!bookingId || !(await walletDocument(db, bookingId, id))) return new Response('Not found', { status: 404 })
  const file = await loadDocument(db, (await getEnv()).DOCS, id)
  if (!file) return new Response('Not found', { status: 404 })
  // ?download=1 saves the file (the visa for the border); otherwise it opens in the browser.
  const save = new URL(request.url).searchParams.get('download') === '1'
  const kind = save ? (await db.first<{ kind: DocumentKind }>('SELECT kind FROM documents WHERE id = ?', id))?.kind ?? 'visa' : null
  return new Response(file.body, {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': kind ? `attachment; filename="${downloadName(kind, file.contentType)}"` : 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'X-Robots-Tag': 'noindex',
    },
  })
}
