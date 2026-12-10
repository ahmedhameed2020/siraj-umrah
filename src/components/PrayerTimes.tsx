'use client'

import { CalculationMethod, Coordinates, PrayerTimes as Adhan } from 'adhan'
import { useEffect, useState } from 'react'
import { rich } from '@/components/GuideText'
import { intlTag } from '@/i18n/config'
import { useT } from '@/i18n/client'

/*
 * Today's prayer times in Makkah and Madinah, worked out on the phone (Umm al-Qura), so they show without
 * a connection. The next prayer is marked. The Haram's own announcement can differ by a minute or two.
 */
const CITIES = {
  makkah: new Coordinates(21.4225, 39.8262),
  madinah: new Coordinates(24.4672, 39.6111),
} as const
type City = keyof typeof CITIES
const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const
type Key = (typeof ORDER)[number]

const riyadhDay = (d: Date) => {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d).split('-').map(Number)
  return new Date(y, m - 1, day)
}

export function PrayerTimes() {
  const { t, locale } = useT()
  const [city, setCity] = useState<City>('makkah')
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  if (!now) return null
  // Saudi time (the Haram's clock), in the page's language with Latin digits.
  const clock = (d: Date) => new Intl.DateTimeFormat(intlTag(locale), { timeZone: 'Asia/Riyadh', hour: 'numeric', minute: '2-digit' }).format(d)
  const params = CalculationMethod.UmmAlQura()
  const today = new Adhan(CITIES[city], riyadhDay(now), params)
  const times = Object.fromEntries(ORDER.map((k) => [k, today[k]])) as Record<Key, Date>
  const next = ORDER.filter((k) => k !== 'sunrise').find((k) => times[k] > now)
  const nextAt = next ? times[next] : new Adhan(CITIES[city], riyadhDay(new Date(now.getTime() + 86_400_000)), params).fajr
  const mins = Math.max(0, Math.round((nextAt.getTime() - now.getTime()) / 60_000))
  const left = mins >= 60 ? t('guide.prayer.hoursMinutes', { h: Math.floor(mins / 60), m: mins % 60 }) : t('guide.prayer.minutes', { count: mins })

  return (
    <section className="g-prayer" aria-label={t('guide.prayer.title')}>
      <div className="g-prayer-head">
        <b>{t('guide.prayer.title')}</b>
        <div role="group" aria-label={t('guide.prayer.city')}>
          {(Object.keys(CITIES) as City[]).map((c) => (
            <button key={c} type="button" aria-pressed={city === c} onClick={() => setCity(c)}>{t(`guide.prayer.${c}`)}</button>
          ))}
        </div>
      </div>
      <p className="g-prayer-next">{rich(t('guide.prayer.next', { prayer: t(`guide.prayer.${next ?? 'fajr'}`) }), { left: <b>{left}</b> })}</p>
      <ol>
        {ORDER.map((k) => <li key={k} className={k === (next ?? 'fajr') ? 'on' : undefined}><span>{t(`guide.prayer.${k}`)}</span><bdi>{clock(times[k])}</bdi></li>)}
      </ol>
      <small>{t('guide.prayer.note')}</small>
    </section>
  )
}
