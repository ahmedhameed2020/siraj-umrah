'use client'

import { useEffect, useState } from 'react'
import { useT } from '@/i18n/client'

/** «بعد 5 ساعات و12 دقيقة» until a moment; once it passes, says the bus is leaving. Updates every minute. */
export function Countdown({ at }: { at: string }) {
  const { t } = useT()
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  if (now == null) return null
  const mins = Math.round((Date.parse(at) - now) / 60_000)
  if (mins <= 0) return <span className="t-count">{t('portal.countdown.now')}</span>
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60
  const parts = [
    d ? t('portal.countdown.days', { count: d }) : '',
    h ? t('portal.countdown.hours', { count: h }) : '',
    !d && m ? t('portal.countdown.minutes', { count: m }) : '',
  ].filter(Boolean)
  return <span className="t-count" aria-live="off">{t('portal.countdown.in', { parts: parts.join(t('portal.countdown.and')) })}</span>
}
