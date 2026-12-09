'use client'

import { CalculationMethod, Coordinates, PrayerTimes as Adhan } from 'adhan'
import { useEffect, useState } from 'react'

/*
 * Today's prayer times in Makkah and Madinah, worked out on the phone (Umm al-Qura), so they show without
 * a connection. The next prayer is marked. The Haram's own announcement can differ by a minute or two.
 */
const CITIES = {
  makkah: { name: 'مكة المكرمة', at: new Coordinates(21.4225, 39.8262) },
  madinah: { name: 'المدينة المنورة', at: new Coordinates(24.4672, 39.6111) },
} as const
const NAMES = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' } as const
type Key = keyof typeof NAMES
const ORDER: Key[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']

const riyadhDay = (d: Date) => {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d).split('-').map(Number)
  return new Date(y, m - 1, day)
}
const clock = (d: Date) => new Intl.DateTimeFormat('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', hour: 'numeric', minute: '2-digit' }).format(d)

export function PrayerTimes() {
  const [city, setCity] = useState<keyof typeof CITIES>('makkah')
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  if (!now) return null
  const params = CalculationMethod.UmmAlQura()
  const today = new Adhan(CITIES[city].at, riyadhDay(now), params)
  const times = Object.fromEntries(ORDER.map((k) => [k, today[k]])) as Record<Key, Date>
  const next = ORDER.filter((k) => k !== 'sunrise').find((k) => times[k] > now)
  const nextAt = next ? times[next] : new Adhan(CITIES[city].at, riyadhDay(new Date(now.getTime() + 86_400_000)), params).fajr
  const mins = Math.max(0, Math.round((nextAt.getTime() - now.getTime()) / 60_000))
  const left = mins >= 60 ? `${Math.floor(mins / 60)} س ${mins % 60} د` : `${mins} دقيقة`

  return (
    <section className="g-prayer" aria-label="مواقيت الصلاة">
      <div className="g-prayer-head">
        <b>مواقيت الصلاة</b>
        <div role="group" aria-label="المدينة">
          {(Object.keys(CITIES) as (keyof typeof CITIES)[]).map((c) => (
            <button key={c} type="button" aria-pressed={city === c} onClick={() => setCity(c)}>{CITIES[c].name}</button>
          ))}
        </div>
      </div>
      <p className="g-prayer-next">{NAMES[next ?? 'fajr']} بعد <b>{left}</b></p>
      <ol>
        {ORDER.map((k) => <li key={k} className={k === (next ?? 'fajr') ? 'on' : undefined}><span>{NAMES[k]}</span><bdi>{clock(times[k])}</bdi></li>)}
      </ol>
      <small>بحساب أم القرى، وقد يختلف دقيقة أو دقيقتين عن أذان الحرم.</small>
    </section>
  )
}
