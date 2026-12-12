'use client'

import { usePathname } from 'next/navigation'
import { ViewTransition, type ReactNode } from 'react'

/**
 * Moving between the panel's pages: the old page fades out and the new one rises gently into place, while the
 * side menu and the tab bar hold still. Browsers without view transitions simply show the new page.
 */
export function PageFade({ children }: { children: ReactNode }) {
  const path = usePathname()
  return <ViewTransition key={path} enter="adm-page-in" exit="adm-page-out" default="none">{children}</ViewTransition>
}
