import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { AdminTabs, type AdminTab } from '@/components/AdminTabs'
import { AdminTitleBar } from '@/components/AdminTitleBar'
import { getDb } from '@/lib/env'
import { unreadNotifications } from '@/lib/notifications'
import { getStaff } from '@/lib/session'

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
  const tabs: AdminTab[] = signedIn
    ? [
        { href: '/admin', label: 'المسجلون', icon: 'people' },
        ...(staff.role === 'admin' ? [{ href: '/admin/trips', label: 'الرحلات', icon: 'trips' } as AdminTab] : []),
        { href: '/admin/notifications', label: 'الإشعارات', icon: 'bell', badge: await unreadNotifications(db, staff.id) },
        ...(staff.role === 'admin' ? [{ href: '/admin/messages', label: 'الرسائل', icon: 'chat' }, { href: '/admin/staff', label: 'الموظفون', icon: 'team' }] as AdminTab[] : []),
      ]
    : []
  return (
    <div className="adm">
      {signedIn && <AdminTitleBar name={staff.name} />}
      {children}
      {tabs.length > 0 && <AdminTabs tabs={tabs} />}
    </div>
  )
}
