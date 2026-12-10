'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { LangChip } from '@/components/LangSwitcher'
import { useT } from '@/i18n/client'
import { barRoute } from './routes'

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
  /** Override the title the route table gives (already translated text). */
  title?: string
  /** Override the back target (null hides the chevron). */
  back?: string | null
  /** Override the single trailing action. */
  action?: ReactNode
  /** Where the language chip sends the visitor back to after switching; defaults to the current path. */
  langBack?: string
}

/**
 * The pilgrim app bar: 56px + safe area, green, a gold hairline, back chevron at the start,
 * a centred title, and at most one trailing action. Title and back come from the route table.
 * When the screen has no other action, the trailing slot carries the language chip (globe).
 */
export function AppBar({ signedIn, title, back, action, langBack }: AppBarProps) {
  const { t } = useT()
  const path = usePathname() ?? '/'
  const route = barRoute(path, signedIn)
  if (route.immersive) return null
  const to = back === undefined ? route.back : back
  const print = t('shell.bar.print')
  const trailing = action !== undefined ? action
    : route.action === 'print' ? <button type="button" className="p-bar-act" onClick={() => window.print()} aria-label={print} title={print}><PrintIcon /></button>
    : route.action === 'login' ? <Link className="p-bar-act text" href="/login">{t('shell.bar.login')}</Link>
    : <LangChip back={langBack ?? path} className="p-bar-act" />

  return (
    <header className="p-bar">
      <div className="p-bar-in">
        {to
          ? <Link className="p-bar-back" href={to} aria-label={t('shell.bar.back')}><Chevron /></Link>
          : <Link className="p-bar-brand" href={signedIn ? '/portal' : '/'} aria-label={t('common.brand.short')}><img src="/media/emblem.jpg" alt="" width={30} height={31} /></Link>}
        {/* Not a heading: each page keeps its own single h1. */}
        <div className="p-bar-title">{title ?? t(route.title)}</div>
        <span className="p-bar-end">{trailing}</span>
      </div>
    </header>
  )
}
