'use client'

import { useEffect, useRef, useState } from 'react'

type State = { kind: 'idle' } | { kind: 'busy' } | { kind: 'ok'; accuracy: number } | { kind: 'fail' }

/**
 * Inside the «تُهت؟» form: asks the phone for its position once and fills the hidden fields.
 * Without page script the fields stay empty and the report still goes, only without a position.
 * A press while the phone is still looking waits for it (ten seconds at most), then sends.
 */
/** The status lines in the pilgrim's language (lost.locate.*); `ok` holds `{m}`, the accuracy in metres. */
export interface LocateWords { busy: string; ok: string; fail: string }

export function LostLocate({ words }: { words: LocateWords }) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<State>({ kind: 'idle' })
  // Held in state, not written into the fields by hand: React would put a hidden field back to its default on the next render.
  const [pos, setPos] = useState({ lat: '', lng: '', acc: '' })
  const latest = useRef(pos)

  useEffect(() => {
    const form = box.current?.closest('form')
    if (!form) return
    let settled = false
    let waiting = false
    const done = () => {
      settled = true
      if (!waiting) return
      // Write the position straight into the form before sending: a submit right now cannot wait for React to re-render.
      const set = (name: string, value: string) => { const f = form.querySelector<HTMLInputElement>(`input[name="${name}"]`); if (f) f.value = value }
      set('lat', latest.current.lat); set('lng', latest.current.lng); set('accuracy', latest.current.acc)
      form.submit()
    }
    if (!('geolocation' in navigator)) { setState({ kind: 'fail' }); done(); return }
    setState({ kind: 'busy' })
    const timer = window.setTimeout(() => { if (!settled) { setState({ kind: 'fail' }); done() } }, 10_500)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (settled) return
        window.clearTimeout(timer)
        const next = { lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6), acc: String(Math.round(p.coords.accuracy)) }
        latest.current = next
        setPos(next)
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
      <input type="hidden" name="lat" value={pos.lat} readOnly />
      <input type="hidden" name="lng" value={pos.lng} readOnly />
      <input type="hidden" name="accuracy" value={pos.acc} readOnly />
      <p className={`lost-loc ${state.kind}`} role="status" aria-live="polite">
        {state.kind === 'busy' ? words.busy
          : state.kind === 'ok' ? words.ok.replace('{m}', String(state.accuracy))
          : state.kind === 'fail' ? words.fail
          : ''}
      </p>
    </div>
  )
}
