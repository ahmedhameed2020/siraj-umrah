import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '../styles/tokens.css'
import '../styles/site.css'
import { Pwa } from '@/components/Pwa'

export const metadata: Metadata = {
  title: 'حملة سراج الحرمين للعمرة',
  description: 'سجّل في رحلة العمرة من الدوحة وتابع حجزك وتأشيرتك.',
  applicationName: 'سراج الحرمين',
  appleWebApp: { capable: true, title: 'سراج الحرمين', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#14402F' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=El+Messiri:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap"
        />
      </head>
      <body>
        {children}
        <Pwa />
      </body>
    </html>
  )
}
