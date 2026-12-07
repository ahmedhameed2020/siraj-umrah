'use client'

import { useEffect, useState } from 'react'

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

/** Lets a signed-in pilgrim turn on the trip reminders the staff send (night before, before the miqat). */
export function PushOptIn() {
  const [state, setState] = useState<State>('loading')

  useEffect(() => {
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
      setState((await register()) ? 'on' : 'error')
    } catch { setState('error') }
  }

  if (state === 'loading' || state === 'unsupported') return null
  return (
    <section className={`p-push ${state}`} aria-live="polite">
      {state === 'on' ? (
        <p><b>تنبيهات الرحلة مفعّلة</b> على هذا الجوال: نذكّرك ليلة السفر وقبل الميقات.</p>
      ) : state === 'install' ? (
        <p><b>لتصلك تنبيهات الرحلة على الآيفون</b> ثبّت الموقع أولًا: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من هناك.</p>
      ) : state === 'blocked' ? (
        <p><b>التنبيهات مقفلة لهذا الموقع.</b> افتحها من إعدادات الجوال إن أردت أن نذكّرك ليلة السفر وقبل الميقات.</p>
      ) : (
        <>
          <p><b>فعّل تنبيهات الرحلة</b> لنذكّرك ليلة السفر، وقبل الميقات بالاستعداد للإحرام.</p>
          <button type="button" className="p-push-go" onClick={turnOn}>{state === 'error' ? 'حاول مرة أخرى' : 'فعّل التنبيهات'}</button>
        </>
      )}
    </section>
  )
}
