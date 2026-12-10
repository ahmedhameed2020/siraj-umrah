import type { Metadata, Viewport } from 'next'
import { RootDocument, baseViewport } from '@/components/RootDocument'
import { NotFoundView } from '@/components/StatusPages'
import { getTr } from '@/i18n/server'

/**
 * An address that matches no route at all (experimental.globalNotFound in next.config.ts). With two root layouts,
 * (site) and (staff), there is no single layout to wrap a 404, so this page brings its own document, in the
 * visitor's language.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: `${t('common.errors.notFoundTitle')} · ${t('common.brand.short')}`, robots: { index: false, follow: false } }
}
export const viewport: Viewport = baseViewport

export default async function GlobalNotFound() {
  const { locale, dir } = await getTr()
  return <RootDocument locale={locale} dir={dir}><NotFoundView /></RootDocument>
}
