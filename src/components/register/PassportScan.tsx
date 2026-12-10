'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { useT } from '@/i18n/client'
import type { MrzRead } from '@/lib/mrz'
import { createReader } from '@/lib/passportOcr'

type State = { kind: 'idle' } | { kind: 'reading'; pct: number } | { kind: 'failed' } | { kind: 'done'; count: number }

/**
 * «صوّر الجواز»: reads the passport's machine-readable strip on the phone itself. The photo never leaves the
 * device, and nothing is filled unless its check digit matches; typing by hand always stays possible.
 */
export function PassportScan({ today, onRead }: { today: string; onRead: (read: MrzRead) => number }) {
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const pick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f) }
  const [state, setState] = useState<State>({ kind: 'idle' })
  const { t } = useT()

  async function read(file: File) {
    setState({ kind: 'reading', pct: 0 })
    try {
      const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const reader = await createReader((pct) => setState({ kind: 'reading', pct }))
      const found = await reader.read(img, today)
      await reader.close()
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
          <strong>{state.kind === 'reading' ? `${t('site.register.scan.reading')} ${state.pct ? t('site.register.scan.percent', { n: state.pct }) : ''}` : state.kind === 'done' ? t('site.register.scan.again') : t('site.register.scan.scan')}</strong>
          <small>{state.kind === 'reading' ? t('site.register.scan.wait') : t('site.register.scan.tip')}</small>
        </span>
      </button>
      <button type="button" className="scan-alt" disabled={state.kind === 'reading'} onClick={() => input.current?.click()}>
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></svg>
        {t('site.register.scan.gallery')}
      </button>
      <p className="scan-note" role="status">
        {state.kind === 'done' ? t('site.register.scan.filled', { fields: t('site.register.scan.fields', { count: state.count }) })
          : state.kind === 'failed' ? t('site.register.scan.failed')
          : t('site.register.scan.note')}
      </p>
    </div>
  )
}
