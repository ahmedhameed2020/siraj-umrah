import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'

/** Every /portal screen sits in the pilgrim app shell: app bar, the screen, four tabs. */
export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PilgrimShell>{children}</PilgrimShell>
}
