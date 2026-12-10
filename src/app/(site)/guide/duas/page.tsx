import type { Metadata } from 'next'
import { DuaReader } from '@/components/DuaReader'
import { getTr } from '@/i18n/server'
import { guideFor } from '@/lib/guide'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('guide.meta.duasTitle'), description: t('guide.meta.duasDescription') }
}

export default async function DuasPage() {
  const { locale } = await getTr()
  return <DuaReader duas={guideFor(locale).duas} />
}
