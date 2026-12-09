import { getDb, getEnv } from '@/lib/env'
import { loadLogo } from '@/lib/settingsAdmin'

export const dynamic = 'force-dynamic'

// The campaign's logo, public: it is the app icon and is printed on papers. Versioned links never change.
export async function GET(request: Request) {
  const url = new URL(request.url)
  let logo: Awaited<ReturnType<typeof loadLogo>> = null
  try {
    logo = await loadLogo(await getDb(), (await getEnv()).DOCS)
  } catch {
    logo = null
  }
  if (!logo) {
    return new Response(null, { status: 302, headers: { Location: new URL('/icons/icon-512.png', url).toString(), 'Cache-Control': 'no-store' } })
  }
  const cache = url.searchParams.get('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
  if (request.headers.get('If-None-Match') === logo.etag) {
    await logo.body.cancel().catch(() => {})
    return new Response(null, { status: 304, headers: { ETag: logo.etag, 'Cache-Control': cache } })
  }
  return new Response(logo.body, {
    headers: { 'Content-Type': logo.contentType, ETag: logo.etag, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
  })
}
