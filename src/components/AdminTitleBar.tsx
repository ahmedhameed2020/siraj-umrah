'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * The staff navigation bar: a back button on inner pages, and the page title once the large one has scrolled away.
 * It also marks a form as busy when it is sent, so a second tap cannot send it twice.
 */
export function AdminTitleBar() {
  const path = usePathname()
  const [title, setTitle] = useState('')
  const [back, setBack] = useState<{ href: string; label: string } | null>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>('.adm-main h1')
    const link = document.querySelector<HTMLAnchorElement>('.adm-main a.adm-back')
    setTitle(heading?.textContent ?? '')
    setBack(link ? { href: link.getAttribute('href') ?? '/admin', label: (link.textContent ?? '').replace('→', '').trim() } : null)
    setScrolled(false)
    document.documentElement.classList.toggle('adm-has-back', !!link)
    if (!heading) return
    const watcher = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { rootMargin: '-52px 0px 0px 0px' })
    watcher.observe(heading)
    return () => watcher.disconnect()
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
    document.addEventListener('submit', onSubmit)
    window.addEventListener('pageshow', onShow)
    return () => { document.removeEventListener('submit', onSubmit); window.removeEventListener('pageshow', onShow); document.documentElement.classList.remove('adm-has-back') }
  }, [])

  if (!title) return null
  return (
    <div className={`adm-bar${scrolled ? ' on' : ''}${back ? ' nav' : ''}`}>
      {back && (
        <Link href={back.href} className="adm-bar-back">
          <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 2l8 8-8 8" /></svg>
          <span>{back.label}</span>
        </Link>
      )}
      <span className="adm-bar-title" aria-hidden="true">{title}</span>
    </div>
  )
}
