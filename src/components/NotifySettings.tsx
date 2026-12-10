'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n/client'

type State = 'loading' | 'unsupported' | 'install' | 'off' | 'on' | 'blocked' | 'error'

function toKey(b64url: string) {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)

/**
 * «الإشعارات» in مساعدة ← الإعدادات: always shows where notifications stand on this phone and lets the pilgrim turn
 * them on or off, send themselves a test, and — when the browser blocks them — read how to allow them again.
 * The one-time card on «حجزي» (PushOptIn) can be dismissed; this row never goes away.
 */
export function NotifySettings() {
  const { t } = useT()
  const [state, setState] = useState<State>('loading')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const read = useCallback(async () => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
    if (!supported) { setState(isIos() && !standalone ? 'install' : 'unsupported'); return }
    if (Notification.permission === 'denied') { setState('blocked'); return }
    if (Notification.permission !== 'granted') { setState('off'); return }
    const reg = await navigator.serviceWorker.ready
    setState((await reg.pushManager.getSubscription()) ? 'on' : 'off')
  }, [])

  useEffect(() => { read().catch(() => setState('error')) }, [read])

  const turnOn = async () => {
    setBusy(true); setNote(null)
    try {
      const p = await Notification.requestPermission()
      if (p !== 'granted') { setState(p === 'denied' ? 'blocked' : 'off'); return }
      const reg = await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        const { publicKey } = await (await fetch('/api/push')).json()
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) })
      }
      const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) })
      setState(res.ok ? 'on' : 'error')
    } catch { setState('error') } finally { setBusy(false) }
  }

  const turnOff = async () => {
    setBusy(true); setNote(null)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {})
        await sub.unsubscribe()
      }
      setState('off')
    } catch { setState('error') } finally { setBusy(false) }
  }

  const test = async () => {
    setBusy(true); setNote(null)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (!sub) { setNote(t('portal.notify.testFailed')); return }
      const res = await fetch('/api/push/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
      setNote(res.ok ? t('portal.notify.testSent') : t('portal.notify.testFailed'))
    } catch { setNote(t('portal.notify.testFailed')) } finally { setBusy(false) }
  }

  const status = {
    loading: ['', ''], on: [t('portal.notify.on'), 'ok'], off: [t('portal.notify.off'), ''], blocked: [t('portal.notify.blocked'), 'warn'],
    install: [t('portal.notify.install'), 'warn'], unsupported: [t('portal.notify.unsupported'), ''], error: [t('portal.notify.error'), 'warn'],
  }[state]

  return (
    <li className="p-notify" aria-live="polite">
      <div className="p-notify-head">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        <div><b>{t('portal.notify.title')}</b>{status[0] && <small className={status[1]}>{status[0]}</small>}</div>
      </div>
      {(state === 'off' || state === 'error') && <p className="p-notify-note">{t('portal.notify.why')}</p>}
      <div className="p-notify-acts">
        {(state === 'off' || state === 'error') && <button type="button" className="ui-btn primary small" disabled={busy} onClick={turnOn}>{t('portal.notify.turnOn')}</button>}
        {state === 'on' && <button type="button" className="ui-btn secondary small" disabled={busy} onClick={test}>{t('portal.notify.test')}</button>}
        {state === 'on' && <button type="button" className="ui-btn tertiary small" disabled={busy} onClick={turnOff}>{t('portal.notify.turnOff')}</button>}
      </div>
      {state === 'blocked' && <p className="p-notify-help">{isIos() ? t('portal.notify.blockedIos') : t('portal.notify.blockedAndroid')}</p>}
      {state === 'install' && <p className="p-notify-help">{t('portal.notify.installIos')}</p>}
      {note && <p className="p-notify-note" role="status">{note}</p>}
    </li>
  )
}
