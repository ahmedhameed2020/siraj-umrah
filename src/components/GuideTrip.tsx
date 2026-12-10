'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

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
  makkah?: { hotel: string; room: string } | null
  madinah?: { hotel: string; room: string } | null
  supervisor?: { name: string; phone: string } | null
}

const digits = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 8 ? `974${d}` : d.replace(/^00/, '')
}

export function GuideTrip({ officePhone }: { officePhone: string }) {
  const [trip, setTrip] = useState<MyTrip | null>(null)
  const [locating, setLocating] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    fetch('/api/my-trip', { credentials: 'same-origin' }).then((r) => r.json()).then(setTrip).catch(() => setTrip({ signedIn: false }))
  }, [])

  const to = trip?.supervisor?.phone ? digits(trip.supervisor.phone) : digits(officePhone)
  const toName = trip?.supervisor?.name || 'مكتب الحملة'

  function lost() {
    const send = (where: string) => {
      const text = [
        'السلام عليكم، أنا تائه وأحتاج مساعدة.',
        trip?.name ? `الاسم: ${trip.name}${trip.number ? ` · حجز ${trip.number}` : ''}` : '',
        trip?.bus ? `الحافلة ${trip.bus.no}` : '',
        where,
      ].filter(Boolean).join('\n')
      window.location.href = `https://wa.me/${to}?text=${encodeURIComponent(text)}`
    }
    if (!navigator.geolocation) { send('لم أستطع تحديد موقعي.'); return }
    setLocating(true); setNote('نحدّد موقعك…')
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); setNote(''); send(`موقعي: https://maps.google.com/?q=${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`) },
      () => { setLocating(false); setNote(''); send('لم أستطع تحديد موقعي، اتصلوا بي.') },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    )
  }

  return (
    <section className="g-trip" aria-label="رحلتي">
      {trip?.signedIn ? (
        <div className="g-trip-card">
          <div className="g-trip-head"><b>رحلتي</b><small>{trip.trip?.name}</small></div>
          <dl>
            <div><dt>الحافلة</dt><dd>{trip.bus ? `رقم ${trip.bus.no}${trip.bus.seat ? ` · مقعد ${trip.bus.seat}` : ''}` : 'تُحدَّد يوم السفر'}</dd></div>
            <div><dt>مكة</dt><dd>{trip.makkah ? `${trip.makkah.hotel} · غرفة ${trip.makkah.room}` : 'عند الوصول'}</dd></div>
            {trip.madinah && <div><dt>المدينة</dt><dd>{trip.madinah.hotel} · غرفة {trip.madinah.room}</dd></div>}
            <div><dt>المشرف</dt><dd>{trip.supervisor?.name || 'يُحدَّد قبل السفر'}{trip.supervisor?.phone && <> · <a href={`tel:+${digits(trip.supervisor.phone)}`} dir="ltr">اتصال</a></>}</dd></div>
          </dl>
        </div>
      ) : trip && (
        <p className="g-trip-in">سافرت معنا؟ <Link href="/login">ادخل لحجزك</Link> لتظهر هنا حافلتك وفندقك ورقم مشرفك، حتى بلا إنترنت.</p>
      )}
      {trip?.signedIn && trip.during ? (
        <Link className="g-lost" href="/portal/lost">
          <span aria-hidden="true">📍</span> أنا تهت<small>نبلغ مشرف حافلتك بمكانك فورًا</small>
        </Link>
      ) : to && (
        <button type="button" className="g-lost" onClick={lost} disabled={locating}>
          <span aria-hidden="true">📍</span> {locating ? note : 'أنا تهت'}<small>يرسل موقعك على واتساب إلى {toName}</small>
        </button>
      )}
    </section>
  )
}
