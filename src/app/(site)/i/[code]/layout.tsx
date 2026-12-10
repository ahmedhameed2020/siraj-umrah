import type { ReactNode } from 'react'
import { PilgrimShell } from '@/components/pilgrim/PilgrimShell'

/** An invitation opened from WhatsApp looks like the app: the pilgrim app bar, tabs if this phone is signed in. */
export default function InviteLayout({ children }: { children: ReactNode }) {
  return <PilgrimShell>{children}</PilgrimShell>
}
