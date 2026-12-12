import { features } from '@/lib/features'
import type { Metadata, Viewport } from 'next'
import { Suspense, type ReactNode } from 'react'
import { AdminTabs, type AdminTab } from '@/components/AdminTabs'
import { AdminSidebar } from '@/components/AdminSidebar'
import { AdminTitleBar } from '@/components/AdminTitleBar'
import { PageFade } from '@/components/PageFade'
import { NativeFeel } from '@/components/NativeFeel'
import { getDb } from '@/lib/env'
import { expireHolds } from '@/lib/expiry'
import { inboxCounts } from '@/lib/inbox'
import { openAlerts } from '@/lib/lost'
import { getStaff } from '@/lib/session'
import { logoUrl } from '@/lib/settingsAdmin'
import { ROLE_NAMES } from '@/lib/staff'
import { getSettings } from '@/lib/trips'

export const metadata: Metadata = {
  title: 'لوحة الإدارة',
  robots: { index: false, follow: false },
  // Added to a phone's home screen from here, the panel is its own app with its own icon.
  manifest: '/admin/app.webmanifest',
  applicationName: 'سراج · الإدارة',
  appleWebApp: { capable: true, title: 'سراج · الإدارة', statusBarStyle: 'default' },
  icons: { icon: '/icons/admin-192.png', apple: '/icons/admin-apple-touch-icon.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#F3F6F2' }
export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const db = await getDb()
  const staff = await getStaff(db)
  const signedIn = staff && !staff.must_change
  // Holds past their deadline are released as soon as anyone on staff looks.
  if (signedIn) await expireHolds(db, new Date())
  // The bell: unread notices, tasks handed to me, and every open lost-pilgrim report (supervisors get only those).
  const lost = signedIn ? (await openAlerts(db)).length : 0
  const unread = signedIn ? await inboxCounts(db, staff, new Date()).then((c) => c.unread + c.mine + c.byKind.lost) : 0
  const settings = signedIn ? await getSettings(db) : {}
  const visaOn = features(settings).visaCentre
  // The campaign's own logo, once uploaded in the settings, heads the side menu.
  const logo = logoUrl(settings) ?? '/icons/icon-192.png'
  const tabs: AdminTab[] = signedIn && staff.role === 'supervisor'
    ? [
        { href: '/admin/today', label: 'اليوم', icon: 'today' },
        { href: '/admin/boarding', label: 'الركاب', icon: 'people' },
        { href: '/admin/rooms', label: 'التسكين', icon: 'bed' },
        { href: '/admin/more', label: 'المزيد', icon: 'more', badge: unread },
      ]
    : signedIn
    ? [
        { href: '/admin', label: 'اليوم', icon: 'today' },
        { href: '/admin/bookings', label: 'المسجلون', icon: 'people' },
        { href: '/admin/rooms', label: 'التسكين', icon: 'bed' },
        ...(staff.role === 'admin' ? [{ href: '/admin/trips', label: 'الرحلات', icon: 'trips' } as AdminTab] : []),
        { href: '/admin/more', label: 'المزيد', icon: 'more', badge: unread },
      ]
    : []
  return (
    <div className={`adm${signedIn ? ' with-side' : ''}`}>
      {signedIn && <AdminTitleBar />}
      {signedIn && <NativeFeel />}
      {signedIn && <Suspense><AdminSidebar name={staff.name} roleName={ROLE_NAMES[staff.role]} admin={staff.role === 'admin'} unread={unread} lost={lost} visa={visaOn || staff.role === 'admin'} crm={staff.role !== 'supervisor'} logo={logo} /></Suspense>}
      <div className="adm-content">{signedIn ? <PageFade>{children}</PageFade> : children}</div>
      {tabs.length > 0 && <AdminTabs tabs={tabs} />}
    </div>
  )
}
