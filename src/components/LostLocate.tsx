'use client'

import { useEffect, useRef, useState } from 'react'

type State = { kind: 'idle' } | { kind: 'busy' } | { kind: 'ok'; accuracy: number } | { kind: 'fail' }

/**
 * Inside the «تُهت؟» form: asks the phone for its position once and fills the hidden fields.
 * Without page script the fields stay empty and the report still goes, only without a position.
 * A press while the phone is still looking waits for it (ten seconds at most), then sends.
 */
export function LostLocate() {
  const box = useRef<HTMLDivElement>(null)
  const lat = useRef<HTMLInputElement>(null)
  const lng = useRef<HTMLInputElement>(null)
  const acc = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<State>({ kind: 'idle' })

  useEffect(() => {
    const form = box.current?.closest('form')
    if (!form) return
    let settled = false
    let waiting = false
    const done = () => {
      settled = true
      if (waiting) form.submit()
    }
    if (!('geolocation' in navigator)) { setState({ kind: 'fail' }); done(); return }
    setState({ kind: 'busy' })
    const timer = window.setTimeout(() => { if (!settled) { setState({ kind: 'fail' }); done() } }, 10_500)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (settled) return
        window.clearTimeout(timer)
        if (lat.current) lat.current.value = p.coords.latitude.toFixed(6)
        if (lng.current) lng.current.value = p.coords.longitude.toFixed(6)
        if (acc.current) acc.current.value = String(Math.round(p.coords.accuracy))
        setState({ kind: 'ok', accuracy: Math.round(p.coords.accuracy) })
        done()
      },
      () => { if (settled) return; window.clearTimeout(timer); setState({ kind: 'fail' }); done() },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
    const onSubmit = (e: SubmitEvent) => {
      if (settled) return
      e.preventDefault()
      waiting = true
      form.querySelector<HTMLButtonElement>('button[type="submit"]')?.setAttribute('aria-busy', 'true')
    }
    form.addEventListener('submit', onSubmit)
    return () => { window.clearTimeout(timer); form.removeEventListener('submit', onSubmit) }
  }, [])

  return (
    <div ref={box} className="lost-locate">
      <input ref={lat} type="hidden" name="lat" defaultValue="" />
      <input ref={lng} type="hidden" name="lng" defaultValue="" />
      <input ref={acc} type="hidden" name="accuracy" defaultValue="" />
      <p className={`lost-loc ${state.kind}`} role="status" aria-live="polite">
        {state.kind === 'busy' ? 'جارٍ تحديد موقعك…'
          : state.kind === 'ok' ? `حُدِّد موقعك (الدقة ±${state.accuracy} م)`
          : state.kind === 'fail' ? 'تعذّر تحديد الموقع، سنرسل البلاغ دون موقع'
          : ''}
      </p>
    </div>
  )
}
