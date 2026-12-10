import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'
import { I18nProvider } from '@/i18n/client'
import { pickMessages } from '@/i18n/dict'
import { getTr } from '@/i18n/server'

/**
 * Every /portal screen sits in the pilgrim app shell: app bar, the screen, four tabs.
 * The `portal` words go to the client components of these screens (QuoteCard, PushOptIn, the wallet…).
 */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const { locale } = await getTr()
  return (
    <I18nProvider locale={locale} messages={pickMessages(locale, ['portal'])}>
      <PilgrimShell>{children}</PilgrimShell>
    </I18nProvider>
  )
}
