'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { barRoute } from './routes'

const BACK = 'رجوع'
const PRINT = 'طباعة أو حفظ PDF'
const LOGIN = 'دخول'

/** Chevron drawn for RTL (pointing to the inline-start edge); [dir=ltr] mirrors it in CSS. */
function Chevron() {
  return <svg className="ui-mirror" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
}
function PrintIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 9V4h10v5M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2M7 14h10v6H7z" /></svg>
}

export interface AppBarProps {
  /** Whether a pilgrim is signed in on this device (decides the back target on /pay and the login action). */
  signedIn: boolean
  /** Override the title the route table gives. */
  title?: string
  /** Override the back target (null hides the chevron). */
  back?: string | null
  /** Override the single trailing action. */
  action?: ReactNode
}

/**
 * The pilgrim app bar: 56px + safe area, green, a gold hairline, back chevron at the start,
 * a centred title, and at most one trailing action. Title and back come from the route table.
 */
export function AppBar({ signedIn, title, back, action }: AppBarProps) {
  const path = usePathname() ?? '/'
  const route = barRoute(path, signedIn)
  if (route.immersive) return null
  const to = back === undefined ? route.back : back
  const trailing = action !== undefined ? action
    : route.action === 'print' ? <button type="button" className="p-bar-act" onClick={() => window.print()} aria-label={PRINT} title={PRINT}><PrintIcon /></button>
    : route.action === 'login' ? <Link className="p-bar-act text" href="/login">{LOGIN}</Link>
    : null

  return (
    <header className="p-bar">
      <div className="p-bar-in">
        {to
          ? <Link className="p-bar-back" href={to} aria-label={BACK}><Chevron /></Link>
          : <Link className="p-bar-brand" href={signedIn ? '/portal' : '/'} aria-label="سراج الحرمين"><img src="/media/emblem.jpg" alt="" width={30} height={31} /></Link>}
        {/* Not a heading: each page keeps its own single h1. */}
        <div className="p-bar-title">{title ?? route.title}</div>
        <span className="p-bar-end">{trailing}</span>
      </div>
    </header>
  )
}
