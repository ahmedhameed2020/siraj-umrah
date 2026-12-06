'use client'
import { useEffect, useState } from 'react'
import { isOutbound } from '@/lib/appEnv'

/**
 * Only on staging: a band saying so, and every link that would reach a real person (WhatsApp, calls,
 * e-mail, other sites) stopped with a short note, so testing never messages a real number.
 */
export function StagingGuard() {
  const [blocked, setBlocked] = useState('')
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !isOutbound(a.getAttribute('href') ?? '', location.href)) return
      e.preventDefault(); e.stopPropagation()
      setBlocked(a.href.replace(/^(https?:\/\/)?([^/?#]+).*$/, '$2'))
      setTimeout(() => setBlocked(''), 3500)
    }
    const open = window.open
    window.open = (url?: string | URL, ...rest) => {
      if (url && isOutbound(String(url), location.href)) { setBlocked(String(url).replace(/^(https?:\/\/)?([^/?#]+).*$/, '$2')); return null }
      return open.call(window, url, ...rest)
    }
    document.addEventListener('click', onClick, true)
    return () => { document.removeEventListener('click', onClick, true); window.open = open }
  }, [])
  return (
    <>
      <div className="staging-band" role="note">بيئة اختبار · بيانات اصطناعية فقط · الروابط الخارجية والرسائل معطّلة</div>
      {blocked && <div className="staging-toast" role="status">في بيئة الاختبار لا نفتح {blocked}</div>}
    </>
  )
}
