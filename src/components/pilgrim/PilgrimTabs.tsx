'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PILGRIM_TABS, activeTab, hidesTabs } from './routes'

export interface PilgrimTabsProps {
  /** Red dot on «مساعدة»: a lost alert of this booking is still open. */
  helpDot?: boolean
}

/** The signed-in pilgrim's bottom tabs: حجزي · حافظتي · الدليل · مساعدة. Full width, 64px + safe area, frosted. */
export function PilgrimTabs({ helpDot = false }: PilgrimTabsProps) {
  const path = usePathname() ?? '/'
  if (hidesTabs(path)) return null
  const on = activeTab(path)
  return (
    <nav className="p-tabs" aria-label="أقسام التطبيق">
      {PILGRIM_TABS.map((t) => {
        const active = on === t.key
        const dot = t.key === 'help' && helpDot
        return (
          <Link key={t.key} href={t.href} className={active ? 'on' : undefined} aria-current={active ? 'page' : undefined}>
            <i>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
              {dot && <em className="p-tabs-dot" aria-hidden="true" />}
            </i>
            <span>{t.label}{dot && <span className="sr-only"> (بلاغ مفتوح)</span>}</span>
          </Link>
        )
      })}
    </nav>
  )
}
