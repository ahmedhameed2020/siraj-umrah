import { AdStudio, type Photo } from '@/components/AdStudio'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate, seatsTaken } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إعلانات الرحلات' }

/** The campaign's own photos an ad can sit on. Generated ad photos join this list as they are added. */
const PHOTOS: Photo[] = [
  { key: 'tawaf', src: '/media/tawaf.jpg', label: 'الطواف' },
  { key: 'nabawi', src: '/media/nabawi.jpg', label: 'المسجد النبوي' },
  { key: 'highway', src: '/media/highway.jpg', label: 'الحافلة على الطريق' },
  { key: 'boarding', src: '/media/boarding.jpg', label: 'الصعود إلى الحافلة' },
  { key: 'dua', src: '/media/dua.jpg', label: 'الدعاء' },
  { key: 'hotel', src: '/media/hotel_ext.jpg', label: 'الفندق' },
]

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const q = await searchParams
  const today = qatarDate(new Date())
  const [trip, trips, settings] = await Promise.all([pickTrip(db, today, q.trip), listTrips(db), getSettings(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">إعلانات الرحلات</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const taken = await seatsTaken(db, trip.id)
  const license = settings.license_no && !settings.license_no.includes('[') ? settings.license_no : undefined
  return (
    <main className="adm-main" data-title="الإعلانات">
      <header className="adm-top">
        <div>
          <h1 className="h">إعلانات الرحلات</h1>
          <p>إعلان جاهز للنشر من بيانات الرحلة: اختر النوع والمقاس والصورة، ثم شارك أو حمّل.</p>
        </div>
      </header>
      <AdStudio
        key={trip.id}
        input={{
          trip: { id: trip.id, name: trip.name, depart_date: trip.depart_date, return_date: trip.return_date, register_until: trip.register_until, visits_madinah: !!trip.visits_madinah, price_no_visa: trip.price_no_visa, price_with_visa: trip.price_with_visa },
          seatsLeft: Math.max(0, capacity(trip) - taken), today, license, phone: settings.phone ?? '', site: 'https://sirajumrah.com',
        }}
        photos={PHOTOS}
        trips={trips.filter((t) => t.status !== 'draft' || t.id === trip.id).map((t) => ({ id: t.id, label: `${t.name} · ${dayMonth(t.depart_date)}` }))}
      />
    </main>
  )
}
