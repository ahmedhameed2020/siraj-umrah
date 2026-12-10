import type { MetadataRoute } from 'next'
import { dirOf } from '@/i18n/config'
import { getTr } from '@/i18n/server'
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

/** In the visitor's language (cookie → booking → Accept-Language), like the pages; Arabic by default. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { locale, t } = await getTr()
  return {
    id: '/',
    name: t('common.brand.full'),
    short_name: t('common.brand.short'),
    description: t('site.manifest.description'),
    lang: locale,
    dir: dirOf(locale),
    // The installed app opens on the pilgrim's own trip (ADR-010); a visitor who is not signed in is sent on to /login.
    start_url: '/portal',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#14402F',
    icons: await icons(),
    shortcuts: [
      { name: t('site.manifest.register'), url: '/register' },
      { name: t('site.manifest.myBooking'), url: '/login' },
    ],
  }
}
