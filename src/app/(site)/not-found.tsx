import type { Metadata } from 'next'
import { NotFoundView } from '@/components/StatusPages'
import { getTr } from '@/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('common.errors.notFoundTitle'), robots: { index: false, follow: false } }
}

/** notFound() inside a pilgrim/visitor page. Addresses that match no route at all get app/global-not-found.tsx. */
export default function NotFound() {
  return <NotFoundView />
}
