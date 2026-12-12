'use client'

import { useEffect } from 'react'

/** Things a finger can press: they give a little under it, like a phone app's buttons. */
const PRESSABLE = '.btn, .back, .chip, .bview > button, .bview-save, .tabbar a, .adm-side nav a, .brow, .counter, .shortcut, .kpi, .bstats button, .cmd-row, .peek-actions a, .task-jump a, .adm-list a'
/** A soft spring: quick to settle with a hint of overshoot. */
const SPRING = 'linear(0, 0.08 2.6%, 0.32 6.4%, 0.72 13%, 0.9 18%, 0.99 23%, 1.02 28%, 1.025 33%, 1.01 44%, 1)'

/**
 * Phone-app touches for the staff panel, all on top of what already works without them:
 * pressed things give a little under the finger, and a bottom sheet or the side drawer can be dragged away.
 * Nothing runs when the person has asked for less motion.
 */
export function NativeFeel() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    // Press: shrink a touch on the way down, spring back on release. Large rows give less than small buttons.
    let pressed: { el: HTMLElement; scale: string; down: Animation } | null = null
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.button !== 0) return
      const el = (e.target as Element).closest<HTMLElement>(PRESSABLE)
      if (!el || el.matches(':disabled, [aria-disabled="true"]')) return
      const scale = String(1 - Math.min(0.04, 8 / Math.max(1, el.offsetWidth)))
      pressed = { el, scale, down: el.animate([{ scale: '1' }, { scale }], { duration: 110, easing: 'ease-out', fill: 'forwards' }) }
    }
    const onUp = () => {
      if (!pressed) return
      const { el, scale, down } = pressed
      pressed = null
      down.cancel()
      el.animate([{ scale }, { scale: '1' }], { duration: 420, easing: SPRING })
    }
    document.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerup', onUp, { passive: true })
    document.addEventListener('pointercancel', onUp, { passive: true })

    // Drag a bottom sheet down, or the side drawer back to its edge, to close it. Lets go with a spring if not far enough.
    let drag: { el: HTMLElement; scrim: HTMLElement | null; axis: 'y' | 'x'; start: number; startOther: number; last: number; t: number; v: number; on: boolean; close: () => void } | null = null
    const onStart = (e: TouchEvent) => {
      if (window.innerWidth >= 900 || e.touches.length !== 1) return
      const t = e.touches[0], target = e.target as Element
      const sheet = target.closest<HTMLElement>('.bsheet.on')
      if (sheet) {
        // From the grip or header any time; from the body only when it is scrolled to the top.
        if (!target.closest('.grip, header') && sheet.scrollTop > 0) return
        if (target.closest('input, select, textarea')) return
        const scrim = document.querySelector<HTMLElement>('.bsheet-scrim.on')
        drag = { el: sheet, scrim, axis: 'y', start: t.clientY, startOther: t.clientX, last: t.clientY, t: e.timeStamp, v: 0, on: false, close: () => scrim?.click() }
        return
      }
      const side = target.closest<HTMLElement>('.adm-side.open')
      if (side) drag = { el: side, scrim: document.querySelector<HTMLElement>('.adm-scrim'), axis: 'x', start: t.clientX, startOther: t.clientY, last: t.clientX, t: e.timeStamp, v: 0, on: false, close: () => window.dispatchEvent(new Event('adm:menu')) }
    }
    const onMove = (e: TouchEvent) => {
      if (!drag) return
      const t = e.touches[0]
      const pos = drag.axis === 'y' ? t.clientY : t.clientX
      const other = drag.axis === 'y' ? t.clientX : t.clientY
      const d = pos - drag.start
      if (!drag.on) {
        // Only a clear pull toward closing (down; for the drawer, toward the right edge) starts a drag.
        if (Math.abs(other - drag.startOther) > Math.abs(d) || d < 6) { if (Math.abs(other - drag.startOther) > 10 || d < -6) drag = null; return }
        drag.on = true
        drag.el.style.transition = 'none'
        if (drag.scrim) drag.scrim.style.transition = 'none'
      }
      e.preventDefault()
      const dt = Math.max(1, e.timeStamp - drag.t)
      drag.v = (pos - drag.last) / dt
      drag.last = pos; drag.t = e.timeStamp
      const size = drag.axis === 'y' ? drag.el.offsetHeight : drag.el.offsetWidth
      drag.el.style.transform = drag.axis === 'y' ? `translateY(${d}px)` : `translateX(${d}px)`
      if (drag.scrim) drag.scrim.style.opacity = String(Math.max(0, 1 - d / size))
    }
    const onEnd = () => {
      if (!drag) return
      const { el, scrim, on, v, close, axis } = drag
      drag = null
      if (!on) return
      const d = (axis === 'y' ? new DOMMatrix(getComputedStyle(el).transform).m42 : new DOMMatrix(getComputedStyle(el).transform).m41)
      const size = axis === 'y' ? el.offsetHeight : el.offsetWidth
      const shut = d > size * 0.3 || v > 0.55
      el.style.transition = shut ? 'transform .26s cubic-bezier(.3, .7, .4, 1), visibility 0s linear .26s' : `transform .5s ${SPRING}`
      if (scrim) scrim.style.transition = 'opacity .26s ease'
      requestAnimationFrame(() => {
        el.style.transform = ''
        if (scrim) scrim.style.opacity = ''
        if (shut) close()
        setTimeout(() => { el.style.transition = ''; if (scrim) scrim.style.transition = '' }, 520)
      })
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('pointerdown', onDown); document.removeEventListener('pointerup', onUp); document.removeEventListener('pointercancel', onUp)
      document.removeEventListener('touchstart', onStart); document.removeEventListener('touchmove', onMove); document.removeEventListener('touchend', onEnd); document.removeEventListener('touchcancel', onEnd)
    }
  }, [])
  return null
}
