import type { Metadata } from 'next'
import { UmrahCompanion } from '@/components/UmrahCompanion'
import { COMPANION, DUAS, quranExcerpt } from '@/lib/guide'

export const metadata: Metadata = {
  title: 'رفيق العمرة',
  description: 'يسير معك خطوة بخطوة: يعدّ أشواط الطواف والسعي، ويذكّرك بالذكر في موضعه.',
}

export default function UmrahCompanionPage() {
  const duas = Object.fromEntries(DUAS.map((d) => [d.key, d]))
  const quran = Object.fromEntries(['rabbana', 'maqam', 'safa'].map((k) => [k, quranExcerpt(k)]))
  return <UmrahCompanion text={COMPANION} duas={duas} quran={quran} />
}
