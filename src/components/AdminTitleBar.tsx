'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { AdmIcon } from './AdmIcon'

/**
 * The phone's navigation bar: a back button on inner pages, the menu button that opens the side drawer,
 * and the page title once the large one has scrolled away.
 * It also marks a form as busy when it is sent, so a second tap cannot send it twice.
 */
export function AdminTitleBar() {
  const path = usePathname()
  const [title, setTitle] = useState('')
  const [back, setBack] = useState<{ href: string; label: string } | null>(null)
  const [scrolled, setScrolled] = useState(false)
  // A page that names itself differently from its big heading (the dashboard) shows that name at all times.
  const [named, setNamed] = useState(false)

  useEffect(() => {
    let watcher: IntersectionObserver | null = null
    // The page may still be loading when the address changes, so look again whenever its content arrives.
    const read = () => {
      const heading = document.querySelector<HTMLElement>('.adm-main h1')
      const link = document.querySelector<HTMLAnchorElement>('.adm-main a.adm-back')
      const own = document.querySelector<HTMLElement>('.adm-main[data-title]')?.dataset.title
      setNamed(!!own)
      setTitle(own ?? heading?.textContent ?? '')
      setBack(link ? { href: link.getAttribute('href') ?? '/admin', label: (link.textContent ?? '').replace('→', '').trim() } : null)
      watcher?.disconnect()
      if (heading) {
        watcher = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { rootMargin: '-52px 0px 0px 0px' })
        watcher.observe(heading)
      }
    }
    setScrolled(false)
    document.querySelectorAll<HTMLDetailsElement>('.adm-menu[open]').forEach((m) => { m.open = false })
    read()
    const main = document.querySelector('.adm-content')
    const changes = new MutationObserver(read)
    if (main) changes.observe(main, { childList: true })
    return () => { watcher?.disconnect(); changes.disconnect() }
  }, [path])

  useEffect(() => {
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement
      if (form.method !== 'post') return
      if (form.dataset.busy) return event.preventDefault()
      form.dataset.busy = '1'
      ;(event.submitter ?? form.querySelector('button[type=submit]'))?.classList.add('busy')
    }
    // A page restored from the back/forward cache must not stay locked.
    const onShow = () => document.querySelectorAll<HTMLFormElement>('form[data-busy]').forEach((f) => { delete f.dataset.busy; f.querySelector('.busy')?.classList.remove('busy') })
    // A tap anywhere else closes an open menu, as on a phone.
    const onTap = (event: Event) => document.querySelectorAll<HTMLDetailsElement>('.adm-menu[open]').forEach((m) => { if (!m.contains(event.target as Node)) m.open = false })
    document.documentElement.classList.add('adm-has-bar')
    document.addEventListener('click', onTap)
    document.addEventListener('submit', onSubmit)
    window.addEventListener('pageshow', onShow)
    return () => { document.removeEventListener('submit', onSubmit); document.removeEventListener('click', onTap); window.removeEventListener('pageshow', onShow); document.documentElement.classList.remove('adm-has-bar') }
  }, [])

  return (
    <div className={`adm-bar nav${scrolled ? ' on' : ''}${named ? ' named' : ''}`}>
      {back ? (
        <Link href={back.href} className="adm-bar-back">
          <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 2l8 8-8 8" /></svg>
          <span>{back.label}</span>
        </Link>
      ) : <span />}
      <span className="adm-bar-title" aria-hidden="true">{title}</span>
      <button type="button" className="adm-bar-menu" onClick={() => window.dispatchEvent(new Event('adm:menu'))} aria-label="القائمة">
        <AdmIcon name="menu" size={22} />
      </button>
    </div>
  )
}
