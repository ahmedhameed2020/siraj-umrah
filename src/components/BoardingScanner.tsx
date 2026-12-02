'use client'

import jsQR from 'jsqr'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

type Result = { tone: 'ok' | 'warn' | 'bad'; title: string; note?: string }

/** Reads the code on a pilgrim's card with the phone camera and marks them as on the bus. */
export function BoardingScanner({ tripId, leg, bus }: { tripId: string; leg: string; bus: number | null }) {
  const router = useRouter()
  const video = useRef<HTMLVideoElement>(null)
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const last = useRef({ code: '', at: 0 })

  async function send(pilgrimId: string) {
    try {
      const response = await fetch('/admin/boarding/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tripId, pilgrimId, leg, bus }) })
      const r = (await response.json()) as { ok: true; name_ar: string; bus_no: number | null; placed?: boolean; already: boolean; wrong_bus: boolean } | { ok: false }
      if (!r.ok) { setResult({ tone: 'bad', title: 'ليس في هذه الرحلة', note: 'البطاقة لا تخص معتمرًا مسجّلًا في هذه الرحلة.' }); navigator.vibrate?.([120, 60, 120]); return }
      if (r.wrong_bus) { setResult({ tone: 'warn', title: r.name_ar, note: `سُجّل حضوره، لكن مكانه حافلة ${r.bus_no}.` }); navigator.vibrate?.([120, 60, 120]) }
      else if (r.already) setResult({ tone: 'warn', title: r.name_ar, note: 'سُجّل حضوره من قبل.' })
      else { setResult({ tone: 'ok', title: r.name_ar, note: r.placed ? `وُضع هو ومن معه في حافلة ${r.bus_no}` : r.bus_no ? `حافلة ${r.bus_no}` : 'بدون حافلة: اختر الحافلة فوق ليُوضع فيها' }); navigator.vibrate?.(60) }
      router.refresh()
    } catch { setResult({ tone: 'bad', title: 'تعذّر الاتصال', note: 'تأكد من الإنترنت وأعد المسح.' }) }
  }

  useEffect(() => {
    if (!on) return
    let stream: MediaStream | null = null
    let timer = 0
    let stopped = false
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const tick = () => {
      const v = video.current
      if (stopped || !v) return
      if (v.readyState >= 2 && v.videoWidth) {
        // A centre square is enough for a card held up to the phone, and keeps each pass fast.
        const side = Math.min(v.videoWidth, v.videoHeight, 720)
        canvas.width = side; canvas.height = side
        context.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, side, side)
        const found = jsQR(context.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' })
        const id = found ? /\/admin\/b\/([\w-]{8,64})/.exec(found.data)?.[1] : undefined
        if (id && (id !== last.current.code || Date.now() - last.current.at > 4000)) { last.current = { code: id, at: Date.now() }; void send(id) }
        else if (found && !id && Date.now() - last.current.at > 4000) { last.current = { code: '', at: Date.now() }; setResult({ tone: 'bad', title: 'ليست بطاقة معتمر', note: 'امسح الرمز المطبوع على بطاقة الحملة.' }) }
      }
      timer = window.setTimeout(tick, 180)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((s) => {
        if (stopped) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined) }
        tick()
      })
      .catch(() => { setError('لم نستطع فتح الكاميرا. اسمح للمتصفح باستخدامها، أو علِّم على الأسماء من القائمة.'); setOn(false) })
      ?? setError('هذا المتصفح لا يفتح الكاميرا. علِّم على الأسماء من القائمة.')
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, tripId, leg, bus])

  return (
    <section className="scan">
      {on ? (
        <div className="scan-view"><video ref={video} playsInline muted /><i aria-hidden="true" /></div>
      ) : (
        <button type="button" className="btn scan-start" onClick={() => { setError(''); setResult(null); setOn(true) }}>افتح الكاميرا وامسح البطاقات</button>
      )}
      {on && <button type="button" className="back" onClick={() => setOn(false)}>إيقاف الكاميرا</button>}
      {error && <p className="reg-warn" role="alert">{error}</p>}
      {result && <p className={`scan-result ${result.tone}`} role="status"><b>{result.title}</b>{result.note && <span>{result.note}</span>}</p>}
    </section>
  )
}
