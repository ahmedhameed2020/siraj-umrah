'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n/client'
import type { GuideManifest } from '@/lib/guide-offline'

/** What the worker says about the copy on this phone. `missing` is checked in the cache itself, not assumed. */
export interface OfflineStatus { version: string | null; at: string | null; missing: string[]; bytes: number }
type Progress = OfflineStatus & { done: number; total: number; finished: boolean; error?: string }

async function ask(type: 'guide-status' | 'guide-prepare', onProgress?: (p: Progress) => void): Promise<Progress> {
  if (!('serviceWorker' in navigator)) throw new Error('unsupported')
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error('no worker')), 8000))])
  return new Promise((yes, no) => {
    const ch = new MessageChannel()
    let timer = setTimeout(() => no(new Error('timeout')), 30_000)
    ch.port1.onmessage = (e: MessageEvent<Progress>) => {
      clearTimeout(timer)
      if (e.data.finished) yes(e.data); else { onProgress?.(e.data); timer = setTimeout(() => no(new Error('timeout')), 30_000) }
    }
    reg.active!.postMessage({ type }, [ch.port2])
  })
}

/** «جهّز دليلك قبل السفر»: saves the whole guide on the phone, then says so only after finding every part of it there. */
export function GuideOffline() {
  const { t, fmt } = useT()
  const [manifest, setManifest] = useState<GuideManifest | null>(null)
  const [status, setStatus] = useState<OfflineStatus | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  const [error, setError] = useState(false)
  const [online, setOnline] = useState(true)

  const refresh = useCallback(async () => {
    setOnline(navigator.onLine)
    fetch('/api/guide/manifest').then((r) => r.json()).then(setManifest).catch(() => setOnline(false))
    try { setStatus(await ask('guide-status')) } catch { /* no worker here */ }
  }, [])
  useEffect(() => {
    void refresh()
    const off = () => setOnline(false)
    addEventListener('online', refresh); addEventListener('offline', off)
    return () => { removeEventListener('online', refresh); removeEventListener('offline', off) }
  }, [refresh])

  async function prepare() {
    setError(false); setPct(0)
    try {
      const r = await ask('guide-prepare', (p) => setPct(Math.round((p.done / Math.max(1, p.total)) * 100)))
      setStatus(r); if (r.error || r.missing.length) setError(true)
    } catch { setError(true) }
    setPct(null)
  }

  const complete = !!status?.version && status.missing.length === 0
  const old = complete && manifest !== null && manifest.version !== status!.version
  const mb = (b: number) => (b / 1_048_576).toFixed(1)
  return (
    <section className="gl-offline" aria-label={t('guide.offline.title')}>
      <h2>{t('guide.offline.title')}</h2>
      {!online && <p className="gl-net" role="status">{t('guide.offline.noNet')}</p>}
      {pct !== null ? (
        <><progress max={100} value={pct} aria-label={t('guide.offline.title')} /><p role="status">{t('guide.offline.working', { pct })}</p></>
      ) : (
        <>
          <p role="status">{complete ? (old ? t('guide.offline.old') : t('guide.offline.ready')) : t('guide.offline.lead')}</p>
          {complete && <p className="gl-ver">{t('guide.offline.stamp', { date: status!.at ? fmt.date(status!.at) : '', size: mb(status!.bytes) })} <bdi dir="ltr">{status!.version!.slice(0, 11)}</bdi></p>}
          {error && <p className="gl-err" role="alert">{t('guide.offline.failed')}</p>}
          {online && (!complete || old || error) && <button type="button" className="h-btn" onClick={prepare}>{complete ? t('guide.offline.update') : t('guide.offline.button')}{manifest && <small> {t('guide.offline.size', { size: mb(manifest.bytes) })}</small>}</button>}
        </>
      )}
      <p className="gl-fine">{t('guide.offline.limit')}</p>
    </section>
  )
}
