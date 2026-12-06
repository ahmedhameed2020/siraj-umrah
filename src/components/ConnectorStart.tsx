'use client'
import { useState } from 'react'

/**
 * Hands one application to the browser connector. The page asks the server to claim it and issue the two
 * short tokens, then passes them to the connector's script on this page (same origin only). The tokens
 * are never shown or stored here.
 */
export function ConnectorStart({ appId }: { appId: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle')
  async function start() {
    setState('busy')
    const res = await fetch('/admin/visa/connector', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appId }) }).catch(() => null)
    const data = res ? await res.json().catch(() => null) : null
    if (!data?.ok) { setState('error'); return }
    window.postMessage({ type: 'siraj-connector:start', appId, fill: data.fill, result: data.result, expiresAt: data.expiresAt }, window.location.origin)
    setState('sent')
  }
  return (
    <span className="connector-start">
      <button type="button" className="btn sm" onClick={start} disabled={state === 'busy' || state === 'sent'}>
        {state === 'sent' ? 'أُرسل إلى الموصّل' : state === 'busy' ? 'جارٍ التجهيز…' : 'قدّم بالموصّل'}
      </button>
      {state === 'error' && <small className="reg-warn">لم يبدأ. ربما يقدّمه شخص آخر، أو انتهت صلاحيتك.</small>}
      {state === 'sent' && <small className="reg-hint">لديك خمس دقائق. أكمل التحقق في البوابة بنفسك، ثم أرسل.</small>}
    </span>
  )
}
