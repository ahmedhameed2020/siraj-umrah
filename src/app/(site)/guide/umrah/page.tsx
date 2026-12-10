import type { Metadata } from 'next'
import { UmrahCompanion } from '@/components/UmrahCompanion'
import { getTr } from '@/i18n/server'
import { COMPANION_QURAN, guideFor, quranExcerpt } from '@/lib/guide'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('guide.meta.companionTitle'), description: t('guide.meta.companionDescription') }
}

export default async function UmrahCompanionPage() {
  const { locale } = await getTr()
  const g = guideFor(locale)
  const duas = Object.fromEntries(g.duas.map((d) => [d.key, d]))
  const quran = Object.fromEntries(COMPANION_QURAN.map((k) => [k, quranExcerpt(k, locale)]))
  return <UmrahCompanion text={g.companion} duas={duas} quran={quran} />
}
