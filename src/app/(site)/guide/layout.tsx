import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'
import { I18nProvider } from '@/i18n/client'
import { pickMessages } from '@/i18n/dict'
import { getTr } from '@/i18n/server'

/**
 * The guide wears the pilgrim app bar; signed-in pilgrims also get their tabs. The companion and dua reader keep their own bars.
 * Its client components (hub, checklist, trip card, prayer times, companion, reader) read the `guide` namespace.
 */
export default async function GuideLayout({ children }: { children: ReactNode }) {
  const { locale } = await getTr()
  return (
    <I18nProvider locale={locale} messages={pickMessages(locale, ['guide'])}>
      <PilgrimShell>{children}</PilgrimShell>
    </I18nProvider>
  )
}
