'use client'

import { usePathname } from 'next/navigation'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

const depth = (p: string) => p.split('/').filter(Boolean).length

const SPRING = 'linear(0, 0.07 2.4%, 0.27 5.8%, 0.66 12%, 0.86 16.8%, 0.96 21.6%, 1.005 26.4%, 1.015 31%, 1.008 40%, 1)'

/**
 * Moving between the panel's pages, the way a phone app does it: going deeper (a booking from the list) slides the
 * new page in from the leading side (the left, in Arabic) on a soft spring, coming back slides it in from the other
 * side, and a move between sections at the same level fades and lifts. Only the page moves: the side menu, top bar
 * and tab bar hold still. A page that later replaces its loading placeholder just fades in (admin-theme.css).
 *
 * Plain animations on purpose: the browser's view transitions draw the screen blank on right-to-left pages in
 * Chrome (checked Dec 2026), so they are not used for this.
 */
export function PageFade({ children }: { children: ReactNode }) {
  const path = usePathname()
  const last = useRef(path)
  useLayoutEffect(() => {
    if (last.current === path) return
    const from = depth(last.current), to = depth(path)
    last.current = path
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const page = document.querySelector<HTMLElement>('.adm-content > main.adm-main')
    if (!page) return
    const off = window.innerWidth < 900 ? Math.round(window.innerWidth * 0.3) : 48
    if (to > from) page.animate([{ translate: `${-off}px 0`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { translate: '0 0', opacity: 1 }], { duration: 460, easing: SPRING })
    else if (to < from) page.animate([{ translate: `${Math.round(off / 2)}px 0`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { translate: '0 0', opacity: 1 }], { duration: 420, easing: SPRING })
    else page.animate([{ translate: '0 8px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.22, .8, .24, 1)' })
  }, [path])
  return children
}
