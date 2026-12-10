'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useT } from '@/i18n/client'
import type { TextKey } from '@/i18n/t'

const TABS: { href: string; label: TextKey; icon: string }[] = [
  { href: '/', label: 'shell.siteTabs.home', icon: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10' },
  { href: '/register', label: 'shell.siteTabs.register', icon: 'M6 3.5h9l3.5 3.5v13.5H6zM9 11h6M9 15h6' },
  { href: '/login', label: 'shell.siteTabs.booking', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5' },
  { href: '/guide', label: 'shell.siteTabs.guide', icon: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20' },
  { href: '/pay', label: 'shell.siteTabs.pay', icon: 'M3 7h18v11H3zM3 11h18M7 15h4' },
]

/**
 * Bottom navigation of the public site, shown only when it runs as an installed app.
 * Signed-in pilgrim screens use PilgrimTabs instead: /portal never shows this bar, and on /guide, /pay and /i
 * the CSS hides it whenever the pilgrim shell has its own tabs (body:has(.p-shell.has-tabs)).
 */
export function TabBar() {
  const { t } = useT()
  const path = usePathname() ?? '/'
  if (path.startsWith('/admin') || path.startsWith('/portal') || path.startsWith('/guide/umrah') || path.startsWith('/guide/duas')) return null
  return (
    <nav className="tabbar" aria-label={t('shell.siteTabs.label')}>
      {TABS.map((tab) => {
        const active = tab.href === '/' ? path === '/' : path.startsWith(tab.href) || (tab.href === '/login' && path.startsWith('/portal'))
        return (
          <Link key={tab.href} href={tab.href} className={active ? 'on' : undefined} aria-current={active ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={tab.icon} /></svg>
            <span>{t(tab.label)}</span>
          </Link>
        )
      })}
    </nav>
  )
}
