import type { MetadataRoute } from 'next'
import { getDb } from '@/lib/env'
import { logoUrl } from '@/lib/settingsAdmin'

// Read per request: the owner's uploaded logo becomes the app icon as soon as it is saved.
export const dynamic = 'force-dynamic'

const STATIC_ICONS: MetadataRoute.Manifest['icons'] = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
]

async function icons(): Promise<MetadataRoute.Manifest['icons']> {
  try {
    const key = (await (await getDb()).first<{ value: string }>(`SELECT value FROM settings WHERE key = 'logo_key'`))?.value
    const src = logoUrl({ logo_key: key })
    if (!src) return STATIC_ICONS
    // A user logo is not padded for masks, so the maskable icon stays the static one (ADR-008).
    return [
      { src, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]
  } catch {
    return STATIC_ICONS
  }
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    id: '/',
    name: 'حملة سراج الحرمين للعمرة',
    short_name: 'سراج الحرمين',
    description: 'سجّل في رحلة العمرة من الدوحة وتابع حجزك وتأشيرتك.',
    lang: 'ar',
    dir: 'rtl',
    // The installed app opens on the pilgrim's own trip (ADR-010); a visitor who is not signed in is sent on to /login.
    start_url: '/portal',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#14402F',
    icons: await icons(),
    shortcuts: [
      { name: 'سجّل في الرحلة', url: '/register' },
      { name: 'متابعة حجزي', url: '/login' },
    ],
  }
}
