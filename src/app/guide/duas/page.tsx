import type { Metadata } from 'next'
import { DuaReader } from '@/components/DuaReader'
import { DUAS } from '@/lib/guide'

export const metadata: Metadata = { title: 'أذكار العمرة', description: 'أذكار العمرة الواردة في الصحيحين، بخط كبير وبمصادرها.' }

export default function DuasPage() {
  return <DuaReader duas={DUAS} />
}
