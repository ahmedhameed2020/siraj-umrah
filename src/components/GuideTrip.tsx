'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { rich } from '@/components/GuideText'
import { useT } from '@/i18n/client'
import { lostMessageAr } from '@/lib/guide-wa'

/*
 * «رحلتي» on the guide: for a signed-in pilgrim, the bus, hotels and supervisor, read from /api/my-trip (kept on
 * the phone with the wallet, so it shows at the Haram without a connection). And «أنا تهت»: the phone's location
 * in a ready WhatsApp message to the supervisor, or to the office when no supervisor is set. Signed in during the
 * trip, it opens /portal/lost instead (ADR-009/010: one «تُهت» for the whole app).
 */
type MyTrip = {
  signedIn: boolean; name?: string; number?: string
  /** The trip is under way: «أنا تهت» opens the portal's «تُهت؟», which alerts the supervisor and the office. */
  during?: boolean
  trip?: { name: string; depart_date: string; return_date: string }
  bus?: { no: number; seat: number | null; time: string } | null
  meeting?: string | null
  makkah?: { hotel: string; room: string } | null
  madinah?: { hotel: string; room: string } | null
  supervisor?: { name: string; phone: string } | null
}

/** A map search by name: the hotel's address is not kept yet, so nothing more precise is claimed. */
const mapOf = (hotel: string, city: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel} ${city}`)}`

const digits = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 8 ? `974${d}` : d.replace(/^00/, '')
}

export function GuideTrip({ officePhone }: { officePhone: string }) {
  const { t, locale } = useT()
  const [trip, setTrip] = useState<MyTrip | null>(null)
  const [locating, setLocating] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    fetch('/api/my-trip', { credentials: 'same-origin' }).then((r) => r.json()).then(setTrip).catch(() => setTrip({ signedIn: false }))
  }, [])

  const to = trip?.supervisor?.phone ? digits(trip.supervisor.phone) : digits(officePhone)
  const toName = trip?.supervisor?.name || t('guide.trip.office')

  function lost() {
    // Arabic first: the supervisor or the office reads it. A non-Arabic pilgrim's own line goes on top, so they see what they send.
    const send = (where: 'located' | 'unknown' | 'denied', mapUrl?: string) => {
      const ar = lostMessageAr({ name: trip?.name, number: trip?.number, bus: trip?.bus?.no, where, mapUrl })
      const text = locale === 'ar' ? ar : `${t('guide.trip.lostLine')}\n\n${ar}`
      window.location.href = `https://wa.me/${to}?text=${encodeURIComponent(text)}`
    }
    if (!navigator.geolocation) { send('unknown'); return }
    setLocating(true); setNote(t('guide.trip.locating'))
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); setNote(''); send('located', `https://maps.google.com/?q=${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`) },
      () => { setLocating(false); setNote(''); send('denied') },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    )
  }

  return (
    <section className="g-trip" aria-label={t('guide.trip.title')}>
      {trip?.signedIn ? (
        <div className="g-trip-card">
          {/* Trip, hotel and people's names are typed by staff: shown as they are. */}
          <div className="g-trip-head"><b>{t('guide.trip.title')}</b><small>{trip.trip?.name}</small></div>
          <dl>
            <div><dt>{t('guide.trip.bus')}</dt><dd>{trip.bus ? (trip.bus.seat ? t('guide.trip.busSeat', { no: trip.bus.no, seat: trip.bus.seat }) : t('guide.trip.busNo', { no: trip.bus.no })) : t('guide.trip.busLater')}</dd></div>
            <div><dt>{t('guide.trip.makkah')}</dt><dd>{trip.makkah ? t('guide.trip.room', { hotel: trip.makkah.hotel, room: trip.makkah.room }) : t('guide.trip.makkahLater')}{trip.makkah && <> · <a href={mapOf(trip.makkah.hotel, 'Makkah')} target="_blank" rel="noopener noreferrer">{t('guide.trip.map')}</a></>}</dd></div>
            {trip.madinah && <div><dt>{t('guide.trip.madinah')}</dt><dd>{t('guide.trip.room', { hotel: trip.madinah.hotel, room: trip.madinah.room })} · <a href={mapOf(trip.madinah.hotel, 'Madinah')} target="_blank" rel="noopener noreferrer">{t('guide.trip.map')}</a></dd></div>}
            {trip.meeting && <div><dt>{t('guide.trip.meeting')}</dt><dd>{trip.meeting}</dd></div>}
            <div><dt>{t('guide.trip.supervisor')}</dt><dd>{trip.supervisor?.name || t('guide.trip.supervisorLater')}{trip.supervisor?.phone && <> · <a href={`tel:+${digits(trip.supervisor.phone)}`}>{t('guide.trip.call')}</a></>}</dd></div>
          </dl>
        </div>
      ) : trip && (
        <p className="g-trip-in">{rich(t('guide.trip.signIn'), { link: <Link href="/login">{t('guide.trip.signInLink')}</Link> })}</p>
      )}
      {trip?.signedIn && trip.during ? (
        <Link className="g-lost" href="/portal/lost">
          <span aria-hidden="true">📍</span> {t('guide.trip.lost')}<small>{t('guide.trip.lostPortalHint')}</small>
        </Link>
      ) : to && (
        <button type="button" className="g-lost" onClick={lost} disabled={locating}>
          <span aria-hidden="true">📍</span> {locating ? note : t('guide.trip.lost')}<small>{t('guide.trip.lostWaHint', { name: toName })}</small>
        </button>
      )}
    </section>
  )
}
