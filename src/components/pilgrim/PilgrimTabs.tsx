'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useT } from '@/i18n/client'
import { PILGRIM_TABS, activeTab, hidesTabs } from './routes'

export interface PilgrimTabsProps {
  /** Red dot on «مساعدة»: a lost alert of this booking is still open. */
  helpDot?: boolean
}

/** The signed-in pilgrim's bottom tabs: حجزي · حافظتي · الدليل · مساعدة. Full width, 64px + safe area, frosted. */
export function PilgrimTabs({ helpDot = false }: PilgrimTabsProps) {
  const { t } = useT()
  const path = usePathname() ?? '/'
  if (hidesTabs(path)) return null
  const on = activeTab(path)
  return (
    <nav className="p-tabs" aria-label={t('shell.tabs.label')}>
      {PILGRIM_TABS.map((tab) => {
        const active = on === tab.key
        const dot = tab.key === 'help' && helpDot
        return (
          <Link key={tab.key} href={tab.href} className={active ? 'on' : undefined} aria-current={active ? 'page' : undefined}>
            <i>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={tab.icon} /></svg>
              {dot && <em className="p-tabs-dot" aria-hidden="true" />}
            </i>
            <span>{t(tab.label)}{dot && <span className="sr-only"> {t('shell.tabs.openAlert')}</span>}</span>
          </Link>
        )
      })}
    </nav>
  )
}
