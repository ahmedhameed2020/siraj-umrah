import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '../styles/tokens.css'
import '../styles/site.css'
import '../styles/contract.css'
import '../styles/admin-theme.css'
import '../styles/forms.css'
import '../styles/home-theme.css'
import '../styles/guide.css'
import '../styles/account.css'
import '../styles/i18n.css'
import { Pwa } from '@/components/Pwa'
import { StagingGuard } from '@/components/StagingGuard'
import { I18nProvider } from '@/i18n/client'
import type { Dir, Locale } from '@/i18n/config'
import { pickMessages } from '@/i18n/dict'
import type { Tr } from '@/i18n/server'
import { IS_STAGING } from '@/lib/appEnv'

/**
 * What both root layouts share (ADR-011): the stylesheets, fonts, iPhone launch screens, the «app» class set before
 * first paint, the staging guard, the service worker, and the `common` + `shell` strings for client components.
 * (site)/layout.tsx renders it in the request's language; (staff)/layout.tsx always in Arabic; global-not-found too.
 */

const OG_LOCALE: Record<Locale, string> = { ar: 'ar_QA', en: 'en_QA', ur: 'ur_PK' }

/** The site-wide metadata in one language. */
export function baseMetadata({ locale, t }: Pick<Tr, 'locale' | 't'>): Metadata {
  const title = t('common.meta.title')
  const description = t('common.meta.description')
  const short = t('common.brand.short')
  return {
    metadataBase: new URL('https://sirajumrah.com'),
    title: { default: title, template: t('common.meta.titleTemplate') },
    description,
    applicationName: short,
    appleWebApp: { capable: true, title: short, statusBarStyle: 'black-translucent' },
    icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
    formatDetection: { telephone: false },
    openGraph: {
      type: 'website', locale: OG_LOCALE[locale], url: '/', siteName: title, title, description,
      images: [{ url: '/og-v2.jpg', width: 1200, height: 630, alt: t('common.meta.ogAlt') }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-v2.jpg'] },
    ...(IS_STAGING ? { robots: { index: false, follow: false } } : {}),
  }
}

export const baseViewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#14402F' }

/** iPhone launch screens: [css width, css height, pixel ratio]. */
const SPLASH: [number, number, number][] = [
  [440, 956, 3], [430, 932, 3], [428, 926, 3], [402, 874, 3], [393, 852, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
]

// Runs before first paint so the app chrome never flashes the website layout.
const APP_MODE = `if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)document.documentElement.classList.add('app')`

export function RootDocument({ locale, dir, children, after }: { locale: Locale; dir: Dir; children: ReactNode; after?: ReactNode }) {
  return (
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        {SPLASH.map(([w, h, r]) => (
          <link
            key={`${w}x${h}@${r}`} rel="apple-touch-startup-image" href={`/splash/${w * r}x${h * r}.png`}
            media={`(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`}
          />
        ))}
        <script dangerouslySetInnerHTML={{ __html: APP_MODE }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=El+Messiri:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap"
        />
      </head>
      <body className={IS_STAGING ? 'is-staging' : undefined}>
        <I18nProvider locale={locale} messages={pickMessages(locale, ['common', 'shell'])}>
          {IS_STAGING && <StagingGuard />}
          {children}
          {after}
          <Pwa />
        </I18nProvider>
      </body>
    </html>
  )
}
