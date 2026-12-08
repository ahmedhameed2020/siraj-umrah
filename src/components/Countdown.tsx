'use client'

import { useEffect, useState } from 'react'

/** «بعد 5 ساعات و12 دقيقة» until a moment; once it passes, says the bus is leaving. Updates every minute. */
export function Countdown({ at }: { at: string }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  if (now == null) return null
  const mins = Math.round((Date.parse(at) - now) / 60_000)
  if (mins <= 0) return <span className="t-count">موعد التحرك الآن</span>
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60
  const parts = [d ? `${d} ${d === 1 ? 'يوم' : d === 2 ? 'يومين' : 'أيام'}` : '', h ? `${h} ${h === 1 ? 'ساعة' : 'ساعات'}` : '', !d && m ? `${m} دقيقة` : ''].filter(Boolean)
  return <span className="t-count" aria-live="off">بعد {parts.join(' و')}</span>
}
