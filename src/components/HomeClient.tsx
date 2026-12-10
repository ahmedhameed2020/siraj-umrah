'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

/**
 * The moving Kaaba behind the title, only where it costs nothing: a wide screen, a connection that is not
 * on data saving, and no request for less motion. Everywhere else the still photo stays (with a slow zoom).
 */
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    const ok = window.matchMedia('(min-width: 900px)').matches
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && !conn?.saveData && !/2g/.test(conn?.effectiveType ?? '')
    if (!ok) return
    v.src = '/media/home/hero.mp4'
    v.muted = true
    v.play().then(() => v.classList.add('on')).catch(() => {})
  }, [])
  return <video ref={ref} className="h-video" muted loop playsInline preload="none" aria-hidden="true" />
}

/** The booking bar that stays at the bottom of the phone once the trip card has scrolled away. */
export function StickyBook({ href, whatsapp, label, waLabel }: { href: string; whatsapp: string; label: string; waLabel: string }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const card = document.getElementById('book')
    const foot = document.querySelector('.site-footer')
    if (!card || !('IntersectionObserver' in window)) return
    let cardOut = false, footIn = false
    const update = () => setShow(cardOut && !footIn)
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === card) cardOut = !e.isIntersecting && e.boundingClientRect.top < 0
        else footIn = e.isIntersecting
      }
      update()
    })
    io.observe(card); if (foot) io.observe(foot)
    return () => io.disconnect()
  }, [])
  return (
    <div className={`h-sticky${show ? ' on' : ''}`} aria-hidden={!show}>
      <Link className="h-btn" href={href} tabIndex={show ? 0 : -1}>{label}</Link>
      <WhatsApp href={whatsapp} label={waLabel} hidden={!show} />
    </div>
  )
}

export function WhatsApp({ href, label, hidden = false }: { href: string; label: string; hidden?: boolean }) {
  return (
    <a className="h-wa" href={href} target="_blank" rel="noopener noreferrer" aria-label={label} tabIndex={hidden ? -1 : 0}>
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.6-1.3a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z" /></svg>
    </a>
  )
}

/**
 * The journey as you scroll, after the trakova.app landing page: a bus rides down the gold route beside
 * the stops, and the label in the header follows the stop on screen. Times are general («الفجر»,
 * «اليوم الثاني») because the real schedule changes from trip to trip.
 */
export function JourneyProgress() {
  useEffect(() => {
    const route = document.querySelector<HTMLElement>('.h-journey')
    const clock = document.getElementById('h-clock')
    if (!route) return
    const stops = Array.from(route.querySelectorAll<HTMLElement>('[data-stop]'))
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const update = () => {
      frame = 0
      const r = route.getBoundingClientRect()
      const mid = window.innerHeight * 0.55
      const p = Math.min(1, Math.max(0, (mid - r.top) / r.height))
      if (!still) route.style.setProperty('--p', p.toFixed(4))
      let current = stops[0]
      for (const s of stops) if (s.getBoundingClientRect().top < mid) current = s
      stops.forEach((s) => s.toggleAttribute('data-here', s === current && r.top < mid))
      if (clock) {
        const label = r.top < mid && r.bottom > 0 ? current?.dataset.stop ?? '' : ''
        if (clock.textContent !== label) clock.textContent = label
        clock.toggleAttribute('data-on', !!label)
      }
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return null
}
