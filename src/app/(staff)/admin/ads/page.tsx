import { AdStudio, type Photo } from '@/components/AdStudio'
import { FONTS_URL } from '@/lib/adRender'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate, seatsTaken } from '@/lib/trips'
import { listCoupons } from '@/lib/discounts'
import { publicQuotes } from '@/lib/quotes'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إعلانات الرحلات' }

/** Photos for the ads: the set made for them first, then the campaign's own. */
const ad = (key: string, label: string): Photo => ({ key, src: `/media/ads/${key}.jpg`, thumb: `/media/ads/${key}-thumb.jpg`, label })
const PHOTOS: Photo[] = [
  ad('haram-night', 'الحرم ليلًا'),
  ad('kaaba-dawn', 'الكعبة فجرًا'),
  ad('dua-night', 'الدعاء'),
  ad('nabawi-sunset', 'المسجد النبوي'),
  ad('supervisor-care', 'المشرف مع المعتمرين'),
  ad('boarding-doha', 'الصعود في الدوحة'),
  ad('bus-highway', 'الحافلة على الطريق'),
  { key: 'tawaf', src: '/media/tawaf.jpg', label: 'الطواف' },
  { key: 'hotel', src: '/media/hotel_ext.jpg', label: 'الفندق' },
]

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const today = qatarDate(new Date())
  const [trip, trips, settings] = await Promise.all([pickTrip(db, today, q.trip), listTrips(db), getSettings(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">إعلانات الرحلات</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const [taken, allCoupons, quotes] = await Promise.all([seatsTaken(db, trip.id), listCoupons(db), publicQuotes(db, 12)])
  // Coupon codes are the owner's, as on the discounts page: other roles make ads without them. An inviter's own
  // «ادعُ أهلك» code is personal and never goes on an ad.
  const coupons = staff.role !== 'admin' ? [] : allCoupons.filter((c) => c.kind !== 'referral' && c.active && (!c.valid_until || c.valid_until >= today) && (c.max_uses == null || c.uses < c.max_uses) && (!c.trip_id || c.trip_id === trip.id))
  const license = settings.license_no && !settings.license_no.includes('[') ? settings.license_no : undefined
  return (
    <main className="adm-main" data-title="الإعلانات">
      <link rel="stylesheet" href={FONTS_URL} precedence="default" />
      <header className="adm-top">
        <div>
          <h1 className="h">إعلانات الرحلات</h1>
          <p>اختر القالب والمقاس، وبيانات الرحلة تُكتب عليه تلقائيًا. ثم شارك أو حمّل.</p>
        </div>
      </header>
      <AdStudio
        key={trip.id}
        input={{
          trip: { id: trip.id, name: trip.name, depart_date: trip.depart_date, return_date: trip.return_date, register_until: trip.register_until, visits_madinah: !!trip.visits_madinah, price_no_visa: trip.price_no_visa, price_with_visa: trip.price_with_visa, hotel: trip.hotel },
          seatsLeft: Math.max(0, capacity(trip) - taken), seatsTotal: capacity(trip), today, license, phone: settings.phone ?? '', site: 'https://sirajumrah.com',
          upcoming: trips.filter((t) => t.status !== 'draft' && t.depart_date >= today).sort((a, b) => a.depart_date.localeCompare(b.depart_date))
            .map((t) => ({ name: t.name, depart_date: t.depart_date, return_date: t.return_date, full: t.status === 'full' || t.seats_taken >= t.capacity })),
        }}
        coupons={coupons.map((c) => ({ id: c.id, code: c.code, amount: c.amount }))}
        canSend={staff.role !== 'supervisor'}
        quotes={quotes.map((q) => ({ id: q.id, text: q.text, name: q.first_name, month: q.month }))}
        photos={PHOTOS}
        trips={trips.filter((t) => t.status !== 'draft' || t.id === trip.id).map((t) => ({ id: t.id, label: `${t.name} · ${dayMonth(t.depart_date)}` }))}
      />
    </main>
  )
}
