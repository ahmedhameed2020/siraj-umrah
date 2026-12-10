import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'

/** /pay wears the pilgrim app bar (tabs when signed in). The page content is its own. */
export default function PayLayout({ children }: { children: ReactNode }) {
  return <PilgrimShell>{children}</PilgrimShell>
}
