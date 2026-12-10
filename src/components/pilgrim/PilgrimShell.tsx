import type { ReactNode } from 'react'
import { getDb } from '@/lib/env'
import { openAlertId } from '@/lib/lost'
import { getPilgrimBooking } from '@/lib/session'
import { AppBar } from './AppBar'
import { PilgrimTabs } from './PilgrimTabs'

export interface ShellState { signedIn: boolean; helpDot: boolean }

/** Who is signed in on this device, and whether their booking has an open «تُهت» alert. Never throws: the shell must render offline-cached and on errors. */
export async function shellState(): Promise<ShellState> {
  try {
    const db = await getDb()
    const bookingId = await getPilgrimBooking(db)
    if (!bookingId) return { signedIn: false, helpDot: false }
    return { signedIn: true, helpDot: !!(await openAlertId(db, bookingId).catch(() => null)) }
  } catch {
    return { signedIn: false, helpDot: false }
  }
}

/**
 * The pilgrim app shell (ADR-010): app bar on top, the screen, and the four tabs when signed in.
 * `.p-shell` hides the marketing TabBar, the site footer and the pages' old website header (CSS in account.css).
 * Pass `state` when the caller already knows it (e.g. a page that read the session); otherwise it is read here.
 */
export async function PilgrimShell({ children, state }: { children: ReactNode; state?: ShellState }) {
  const s = state ?? await shellState()
  return (
    <div className={`p-shell${s.signedIn ? ' has-tabs' : ''}`}>
      <AppBar signedIn={s.signedIn} />
      <div className="p-screen">{children}</div>
      {s.signedIn && <PilgrimTabs helpDot={s.helpDot} />}
    </div>
  )
}
