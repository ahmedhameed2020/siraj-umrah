'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useT } from '@/i18n/client'
import { PILGRIM_TABS, activeTab, hidesTabs } from './routes'

export interface PilgrimTabsProps {
  /** Red dot on «مساعدة»: a lost alert of this booking is still open. */
  helpDot?: boolean
  /** During the trip: a raised red «تُهت؟» button in the middle of the bar, on every screen. */
  lostTab?: boolean
}

const PIN = 'M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'

/** The signed-in pilgrim's bottom tabs: حجزي · حافظتي · الدليل · مساعدة. Full width, 64px + safe area, frosted. */
export function PilgrimTabs({ helpDot = false, lostTab = false }: PilgrimTabsProps) {
  const { t } = useT()
  const path = usePathname() ?? '/'
  if (hidesTabs(path)) return null
  const on = activeTab(path)
  const link = (tab: (typeof PILGRIM_TABS)[number]) => {
    const active = on === tab.key
    // With the «تُهت؟» button showing, its own dot marks an open alert instead of «مساعدة».
    const dot = tab.key === 'help' && helpDot && !lostTab
    return (
      <Link key={tab.key} href={tab.href} className={active ? 'on' : undefined} aria-current={active ? 'page' : undefined}>
        <i>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={tab.icon} /></svg>
          {dot && <em className="p-tabs-dot" aria-hidden="true" />}
        </i>
        <span>{t(tab.label)}{dot && <span className="sr-only"> {t('shell.tabs.openAlert')}</span>}</span>
      </Link>
    )
  }
  const lostOn = path.startsWith('/portal/lost')
  return (
    <nav className={`p-tabs${lostTab ? ' five' : ''}`} aria-label={t('shell.tabs.label')}>
      {PILGRIM_TABS.slice(0, 2).map(link)}
      {lostTab && (
        <Link href="/portal/lost" className={`p-tabs-sos${lostOn ? ' on' : ''}`} aria-current={lostOn ? 'page' : undefined}>
          <i>
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PIN} /></svg>
            {helpDot && <em className="p-tabs-dot" aria-hidden="true" />}
          </i>
          <span>{t('shell.tabs.lost')}{helpDot && <span className="sr-only"> {t('shell.tabs.lostOpen')}</span>}</span>
        </Link>
      )}
      {PILGRIM_TABS.slice(2).map(link)}
    </nav>
  )
}
