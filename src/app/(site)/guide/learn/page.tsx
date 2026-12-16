import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GuideApp } from '@/components/guide/GuideApp'
import { getGuide } from '@/content/guide'
import { getTr } from '@/i18n/server'
import { guideFor } from '@/lib/guide'
import { getDb } from '@/lib/env'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('guide.learn.title'), description: t('guide.learn.tagline') }
}

/** The full companion (ADR-014). Nothing approved yet on the live site means the page does not exist there. */
export default async function LearnPage() {
  const { locale } = await getTr()
  const own = getGuide(locale)
  // No approved translation: the approved Arabic, said plainly, rather than an empty page.
  const guide = own.records.length ? own : getGuide('ar')
  if (!guide.records.length) notFound()
  const g = guideFor(locale)
  const s = await getSettings(await getDb())
  return <GuideApp guide={guide} contentLang={own.records.length ? locale : 'ar'} checklist={g.checklist} numbers={g.numbers} officePhone={(s.phone ?? '').replace(/\D/g, '')} />
}
