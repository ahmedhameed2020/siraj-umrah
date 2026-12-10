'use client'

import { useEffect, useState } from 'react'
import { useT } from '@/i18n/client'

type State = 'loading' | 'unsupported' | 'install' | 'ask' | 'on' | 'blocked' | 'error'

function toKey(b64url: string) {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

async function register(): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { publicKey } = await (await fetch('/api/push')).json()
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) })
  }
  const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) })
  return res.ok
}

const HIDE_KEY = 'siraj.push.hidden'

/**
 * Lets a signed-in pilgrim turn on the trip reminders the staff send (night before, before the miqat). Asked once:
 * «ليس الآن» hides it on this phone, and once reminders are on it says so only right after turning them on.
 */
export function PushOptIn() {
  const { t } = useT()
  const [state, setState] = useState<State>('loading')
  const [justOn, setJustOn] = useState(false)
  const [hidden, setHidden] = useState(false)
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDE_KEY, '1') } catch { /* private mode */ } }

  useEffect(() => {
    // On phones «جهّز جوالك للرحلة» (SetupGate, ADR-012) asks instead; this card stays for computers.
    if (matchMedia('(pointer: coarse)').matches) { setHidden(true); return }
    try { if (localStorage.getItem(HIDE_KEY)) setHidden(true) } catch { /* private mode */ }
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    if (!supported) { setState(ios && !standalone ? 'install' : 'unsupported'); return }
    if (Notification.permission === 'denied') { setState('blocked'); return }
    if (Notification.permission === 'granted') {
      // Already allowed: make sure this browser is saved and tied to this booking.
      register().then((ok) => setState(ok ? 'on' : 'error')).catch(() => setState('error'))
      return
    }
    setState('ask')
  }, [])

  const turnOn = async () => {
    try {
      const p = await Notification.requestPermission()
      if (p !== 'granted') { setState(p === 'denied' ? 'blocked' : 'ask'); return }
      const ok = await register()
      setState(ok ? 'on' : 'error'); setJustOn(ok)
    } catch { setState('error') }
  }

  if (state === 'loading' || state === 'unsupported' || (state === 'on' && !justOn) || (hidden && !justOn)) return null
  return (
    <section className={`p-push ${state}`} aria-live="polite">
      {state === 'on' ? (
        <p><b>{t('portal.push.onTitle')}</b> {t('portal.push.onText')}</p>
      ) : state === 'install' ? (
        <p><b>{t('portal.push.installTitle')}</b> {t('portal.push.installText')}</p>
      ) : state === 'blocked' ? (
        <p><b>{t('portal.push.blockedTitle')}</b> {t('portal.push.blockedText')}</p>
      ) : (
        <>
          <p><b>{t('portal.push.askTitle')}</b> {t('portal.push.askText')}</p>
          <button type="button" className="p-push-go" onClick={turnOn}>{state === 'error' ? t('portal.push.retry') : t('portal.push.turnOn')}</button>
        </>
      )}
      {state !== 'on' && <button type="button" className="linkish p-push-later" onClick={hide}>{state === 'ask' || state === 'error' ? t('portal.push.later') : t('portal.push.close')}</button>}
    </section>
  )
}
