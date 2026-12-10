import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'

/** The guide wears the pilgrim app bar; signed-in pilgrims also get their tabs. The companion and dua reader keep their own bars. */
export default function GuideLayout({ children }: { children: ReactNode }) {
  return <PilgrimShell>{children}</PilgrimShell>
}
