'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

type State = 'loading' | 'unsupported' | 'install' | 'ask' | 'busy' | 'on' | 'blocked' | 'error'

function toKey(b64url: string) {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

/** Subscribes through the site's service worker and saves it as a phone of the signed-in staff member. */
async function register(): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { publicKey } = await (await fetch('/api/push')).json()
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) })
  }
  const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...sub.toJSON(), staff: true }) })
  return res.ok
}

/** «فعّل الإشعارات على هذا الجهاز» on the staff «ما يصلني» page. */
export function StaffPushButton() {
  const router = useRouter()
  const [state, setState] = useState<State>('loading')

  useEffect(() => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    if (!supported) { setState(ios && !standalone ? 'install' : 'unsupported'); return }
    if (Notification.permission === 'denied') { setState('blocked'); return }
    if (Notification.permission === 'granted') {
      // Already allowed here: on only if this browser already has a subscription (saved again, tied to this account).
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then(async (sub) => setState(sub ? ((await register()) ? 'on' : 'error') : 'ask'))
        .catch(() => setState('error'))
      return
    }
    setState('ask')
  }, [])

  const turnOn = async () => {
    setState('busy')
    try {
      const p = await Notification.requestPermission()
      if (p !== 'granted') { setState(p === 'denied' ? 'blocked' : 'ask'); return }
      const ok = await register()
      setState(ok ? 'on' : 'error')
      if (ok) router.refresh()
    } catch { setState('error') }
  }

  return (
    <div className={`fx-push ${state}`} aria-live="polite">
      {state === 'loading' ? (
        <p className="fx-hint">جارٍ التحقق من هذا الجهاز…</p>
      ) : state === 'unsupported' ? (
        <p><b>غير مدعوم:</b> هذا المتصفح لا يستقبل الإشعارات. جرّب Chrome أو Safari حديثًا.</p>
      ) : state === 'install' ? (
        <p><b>على الآيفون</b> ثبّت الموقع أولًا: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتح لوحة التحكم من هناك.</p>
      ) : state === 'on' ? (
        <p><b>مفعّل ✓</b> تصل الإشعارات إلى هذا الجهاز.</p>
      ) : state === 'blocked' ? (
        <p><b>تم الرفض:</b> الإشعارات مقفلة لهذا الموقع. افتحها من إعدادات المتصفح أو الجوال ثم أعد تحميل الصفحة.</p>
      ) : (
        <>
          {state === 'error' && <p className="fx-err">تعذّر التفعيل. حاول مرة أخرى.</p>}
          <button type="button" className="btn" onClick={turnOn} disabled={state === 'busy'}>
            {state === 'busy' ? 'جارٍ التفعيل…' : 'فعّل الإشعارات على هذا الجهاز'}
          </button>
        </>
      )}
    </div>
  )
}
