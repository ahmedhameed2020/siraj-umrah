'use client'

import { useEffect } from 'react'

/** Starts the muted clips that are on screen and fades sections in as they scroll into view. */
export function Motion() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const play = (v: HTMLVideoElement) => { v.muted = true; v.play().catch(() => {}) }
    const observers: IntersectionObserver[] = []

    if (!reduced && 'IntersectionObserver' in window) {
      const videos = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const v = e.target as HTMLVideoElement
          if (e.isIntersecting) play(v); else v.pause()
        }
      }, { threshold: 0.2 })
      // Hidden clips (the desktop arches on a phone) have no box and are never loaded.
      document.querySelectorAll<HTMLVideoElement>('video[data-clip]').forEach((v) => { if (v.offsetParent !== null) videos.observe(v) })
      observers.push(videos)

      const reveal = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.remove('pre'); reveal.unobserve(e.target) }
      }, { threshold: 0.12 })
      document.querySelectorAll('.rv').forEach((el) => {
        if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add('pre'); reveal.observe(el) }
      })
      observers.push(reveal)
    }
    return () => observers.forEach((o) => o.disconnect())
  }, [])
  return null
}
