'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { parseMrz, type MrzRead } from '@/lib/mrz'

type State = { kind: 'idle' } | { kind: 'reading'; pct: number } | { kind: 'failed' } | { kind: 'done'; count: number }

/** Draws part of the photo in grey, upscaled with contrast stretched: what the OCR reads best. */
function prepare(img: ImageBitmap, fromY: number): HTMLCanvasElement {
  const sy = Math.round(img.height * fromY)
  const sh = img.height - sy
  const scale = Math.min(3, Math.max(1, 1800 / img.width))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(sh * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, c.width, c.height)
  const data = ctx.getImageData(0, 0, c.width, c.height)
  const px = data.data
  let lo = 255, hi = 0
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000
    px[i] = g; if (g < lo) lo = g; if (g > hi) hi = g
  }
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < px.length; i += 4) { const v = ((px[i] - lo) / span) * 255; px[i] = px[i + 1] = px[i + 2] = v }
  ctx.putImageData(data, 0, 0)
  return c
}

/**
 * «صوّر الجواز»: reads the passport's machine-readable strip on the phone itself. The photo never leaves the
 * device, and nothing is filled unless its check digit matches; typing by hand always stays possible.
 */
export function PassportScan({ today, onRead }: { today: string; onRead: (read: MrzRead) => number }) {
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const pick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f) }
  const [state, setState] = useState<State>({ kind: 'idle' })

  async function read(file: File) {
    setState({ kind: 'reading', pct: 0 })
    try {
      const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const { createWorker, PSM } = await import('tesseract.js')
      const worker = await createWorker('eng', 1, {
        logger: (m) => { if (m.status === 'recognizing text') setState({ kind: 'reading', pct: Math.round(m.progress * 100) }) },
      })
      await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      let found: MrzRead | null = null
      // The strip sits at the bottom of the photo page; fall back to the whole photo if it was framed loosely.
      for (const fromY of [0.6, 0.4, 0]) {
        const { data } = await worker.recognize(prepare(img, fromY))
        found = parseMrz(data.text, today)
        if (found && (found.passport_no || found.birth)) break
      }
      await worker.terminate()
      img.close()
      const count = found ? onRead(found) : 0
      setState(count ? { kind: 'done', count } : { kind: 'failed' })
    } catch {
      setState({ kind: 'failed' })
    }
  }

  return (
    <div className={`scan scan-${state.kind}`}>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <button type="button" className="scan-btn" disabled={state.kind === 'reading'} onClick={() => camera.current?.click()}>
        <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8V6a2 2 0 0 1 2-2h2M17 4h2a2 2 0 0 1 2 2v2M21 16v2a2 2 0 0 1-2 2h-2M7 20H5a2 2 0 0 1-2-2v-2" /><path d="M7 15h10M7 12h10" />
        </svg>
        <span>
          <strong>{state.kind === 'reading' ? `نقرأ الجواز… ${state.pct ? `${state.pct}٪` : ''}` : state.kind === 'done' ? 'صوّر مرة أخرى' : 'صوّر الجواز'}</strong>
          <small>{state.kind === 'reading' ? 'لحظات من فضلك' : 'صفحة البيانات كاملة، والسطران في أسفلها واضحان'}</small>
        </span>
      </button>
      <button type="button" className="scan-alt" disabled={state.kind === 'reading'} onClick={() => input.current?.click()}>
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></svg>
        اختر صورة الجواز من الاستديو
      </button>
      <p className="scan-note" role="status">
        {state.kind === 'done' ? `✓ عبّأنا ${state.count === 1 ? 'خانة واحدة' : `${state.count} خانات`} من الجواز. راجعها قبل المتابعة.`
          : state.kind === 'failed' ? 'لم نتمكن من قراءة الجواز. صوّره في إضاءة جيدة بدون لمعة، أو اكتب البيانات بنفسك.'
          : 'الصورة تُقرأ على جهازك ولا تُرفع. ويمكنك الكتابة يدويًا دائمًا.'}
      </p>
    </div>
  )
}
