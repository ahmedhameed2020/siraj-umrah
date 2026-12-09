import { getDb } from '@/lib/env'
import { logoUrl } from '@/lib/settingsAdmin'

// Read per request: the owner's uploaded logo becomes the app icon as soon as it is saved.
export const dynamic = 'force-dynamic'

const STATIC_ICONS = [
  { src: '/icons/admin-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icons/admin-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/icons/admin-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
]

// The staff panel installs as its own app, separate from the pilgrims' one.
const MANIFEST = {
  id: '/admin',
  name: 'سراج الحرمين · الإدارة',
  short_name: 'سراج · الإدارة',
  description: 'لوحة موظفي حملة سراج الحرمين: المسجلون والرحلات والدفعات.',
  lang: 'ar',
  dir: 'rtl',
  start_url: '/admin',
  scope: '/admin',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#F3F6F2',
  theme_color: '#6E1433',
  icons: STATIC_ICONS,
}

async function icons() {
  try {
    const key = (await (await getDb()).first<{ value: string }>(`SELECT value FROM settings WHERE key = 'logo_key'`))?.value
    const src = logoUrl({ logo_key: key })
    if (!src) return STATIC_ICONS
    // A user logo is not padded for masks, so the maskable icon stays the static one (ADR-008).
    return [
      { src, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src, sizes: '192x192', type: 'image/png', purpose: 'any' },
      STATIC_ICONS[2],
    ]
  } catch {
    return STATIC_ICONS
  }
}

export async function GET() {
  return new Response(JSON.stringify({ ...MANIFEST, icons: await icons() }), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300' } })
}
