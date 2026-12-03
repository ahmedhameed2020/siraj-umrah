'use client'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

/**
 * Picks a photo of the signature or stamp, takes the white paper out from behind the ink and crops it
 * close, shows the result, and saves it. A photo taken on paper prints cleanly over the receipt this way.
 */
export function SealUpload({ kind, label }: { kind: 'signature' | 'stamp'; label: string }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')

  async function pick(file: File) {
    setState('busy')
    try {
      const img = await createImageBitmap(file)
      const scale = Math.min(1, 900 / Math.max(img.width, img.height))
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale)
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const x = c.getContext('2d')!
      x.drawImage(img, 0, 0, w, h)
      const data = x.getImageData(0, 0, w, h); const p = data.data
      let minX = w, minY = h, maxX = -1, maxY = -1
      for (let i = 0; i < p.length; i += 4) {
        const light = (p[i] + p[i + 1] + p[i + 2]) / 3
        // Paper goes clear; faint ink fades in proportion, so edges stay soft.
        if (light > 215) p[i + 3] = 0
        else if (light > 160) p[i + 3] = Math.round(p[i + 3] * (215 - light) / 55)
        if (p[i + 3] > 40) { const n = i / 4, px = n % w, py = (n - px) / w; if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py }
      }
      x.putImageData(data, 0, 0)
      if (maxX < 0) throw new Error('empty')
      const pad = 6, cx = Math.max(0, minX - pad), cy = Math.max(0, minY - pad)
      const cw = Math.min(w, maxX + pad) - cx, ch = Math.min(h, maxY + pad) - cy
      const out = document.createElement('canvas'); out.width = cw; out.height = ch
      out.getContext('2d')!.drawImage(c, cx, cy, cw, ch, 0, 0, cw, ch)
      const png = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
      if (!png) throw new Error('blob')
      setBlob(png); setPreview(URL.createObjectURL(png)); setState('idle')
    } catch { setState('error') }
  }

  async function save() {
    if (!blob) return
    setState('busy')
    const form = new FormData(); form.set('kind', kind); form.set('file', blob, `${kind}.png`)
    const res = await fetch('/admin/seal', { method: 'POST', body: form }).catch(() => null)
    if (!res?.ok) { setState('error'); return }
    setBlob(null); setPreview(null); setState('idle'); router.refresh()
  }

  return (
    <div className="seal-up">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = '' }} />
      {preview ? (
        <>
          <div className="seal-preview"><img src={preview} alt={`معاينة ${label}`} /></div>
          <p className="reg-hint">أُزيلت خلفية الورقة البيضاء. هكذا سيظهر على الأوراق.</p>
          <div className="seal-actions">
            <button type="button" className="btn" onClick={save} disabled={state === 'busy'}>{state === 'busy' ? 'جارٍ الحفظ…' : `حفظ ${label}`}</button>
            <button type="button" className="back" onClick={() => { setPreview(null); setBlob(null) }}>إلغاء</button>
          </div>
        </>
      ) : (
        <button type="button" className="back" onClick={() => input.current?.click()} disabled={state === 'busy'}>{state === 'busy' ? 'جارٍ التجهيز…' : `صوّر أو اختر صورة ${label}`}</button>
      )}
      {state === 'error' && <p className="reg-warn" role="alert">لم تنجح العملية. جرّب صورة أوضح على ورقة بيضاء.</p>}
    </div>
  )
}
