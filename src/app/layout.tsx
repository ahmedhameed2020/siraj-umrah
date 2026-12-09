import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '../styles/tokens.css'
import '../styles/site.css'
import '../styles/admin-theme.css'
import '../styles/forms.css'
import '../styles/home-theme.css'
import '../styles/guide.css'
import '../styles/account.css'
import { Pwa } from '@/components/Pwa'
import { TabBar } from '@/components/TabBar'
import { StagingGuard } from '@/components/StagingGuard'
import { IS_STAGING } from '@/lib/appEnv'

const TITLE = 'حملة سراج الحرمين للعمرة'
const DESCRIPTION = 'عمرة بالحافلة من الدوحة. سجّل من جوالك وتابع حجزك وتأشيرتك.'

export const metadata: Metadata = {
  metadataBase: new URL('https://sirajumrah.com'),
  title: { default: TITLE, template: '%s · سراج الحرمين' },
  description: DESCRIPTION,
  applicationName: 'سراج الحرمين',
  appleWebApp: { capable: true, title: 'سراج الحرمين', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
  openGraph: {
    type: 'website', locale: 'ar_QA', url: '/', siteName: TITLE, title: TITLE, description: DESCRIPTION,
    images: [{ url: '/og-v2.jpg', width: 1200, height: 630, alt: 'من الدوحة إلى الحرمين: عمرة بالحافلة مع حملة سراج الحرمين' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: ['/og-v2.jpg'] },
  ...(IS_STAGING ? { robots: { index: false, follow: false } } : {}),
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#14402F' }

/** iPhone launch screens: [css width, css height, pixel ratio]. */
const SPLASH: [number, number, number][] = [
  [440, 956, 3], [430, 932, 3], [428, 926, 3], [402, 874, 3], [393, 852, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
]

// Runs before first paint so the app chrome never flashes the website layout.
const APP_MODE = `if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)document.documentElement.classList.add('app')`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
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
        {IS_STAGING && <StagingGuard />}
        {children}
        <TabBar />
        <Pwa />
      </body>
    </html>
  )
}
