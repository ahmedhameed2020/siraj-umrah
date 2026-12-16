import { getGuide } from '@/content/guide'
import data from '@/content/guide/data/pictures.json'

export const dynamic = 'force-dynamic'
/** A generated picture, only while it is shown by the guide: approved, or a draft on staging. The address carries its fingerprint, so a changed picture has a new one. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const shown = getGuide('ar').records.some((r) => r.picture?.src === `/api/guide/picture/${id}`)
  const file = (data as Record<string, { data: string; sha: string }>)[id.slice(0, 6)]
  if (!shown || !file) return new Response(null, { status: 404 })
  return new Response(Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=604800', 'X-Robots-Tag': 'noindex' } })
}
