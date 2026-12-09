'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const ICONS = {
  today: 'M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  bed: 'M3 18.500V6.500M3 14.500h18v4M21 14.500v-2.500a3 3 0 0 0-3-3h-7v5.500M7 12.200a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.600Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0Z',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.7-3.6 3.2-5 6.5-5s5.8 1.4 6.5 5M16 4.4a3.5 3.5 0 0 1 0 6.2M18.5 15.3c1.7.6 2.7 2 3 4.7',
  trips: 'M5 16V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5V16M4 16h16v2.5H4zM5 10.5h14M7.5 18.5V20M16.5 18.5V20',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0',
  chat: 'M4 5.5h16v11H10l-4.5 3.5v-3.5H4z M8 9.5h8M8 12.5h5',
  team: 'M4 5h16v14H4zM9 12.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 16c.4-1.6 1.5-2.2 3-2.2s2.6.6 3 2.2M14.5 9.5h3M14.5 12.5h3',
} as const

export interface AdminTab { href: string; label: string; icon: keyof typeof ICONS; badge?: number }

/** Floating navigation for the staff screens. */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const path = usePathname()
  if (['/admin/login', '/admin/setup', '/admin/print', '/admin/cards', '/admin/rooms/print', '/admin/receipts'].some((p) => path.startsWith(p))) return null
  return (
    <nav className="tabbar adm-tabs" aria-label="أقسام اللوحة">
      {tabs.map((t) => {
        const active =
          t.href === '/admin' ? path === '/admin'
          : t.href === '/admin/bookings' ? path.startsWith('/admin/bookings') || path.startsWith('/admin/pilgrims')
          : t.href === '/admin/more' ? ['/admin/more', '/admin/notifications', '/admin/push', '/admin/messages', '/admin/staff', '/admin/password', '/admin/settings'].some((x) => path.startsWith(x))
          : path.startsWith(t.href)
        return (
          <Link key={t.href} href={t.href} className={active ? 'on' : undefined} aria-current={active ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[t.icon]} /></svg>
            <span>{t.label}</span>
            {!!t.badge && <b className="dot" aria-label={`${t.badge} جديد`}>{t.badge}</b>}
          </Link>
        )
      })}
    </nav>
  )
}
