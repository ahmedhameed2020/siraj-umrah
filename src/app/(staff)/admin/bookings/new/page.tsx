import { RegisterForm } from '@/components/register/RegisterForm'
import { I18nProvider } from '@/i18n/client'
import { pickMessages } from '@/i18n/dict'
import { registerMessages } from '@/i18n/dict/slices'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { issueFormToken } from '@/lib/guard'
import { capacity } from '@/lib/rules'
import { requireStaff, signingKey } from '@/lib/session'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'حجز جديد' }

/** Staff enter a booking taken by phone or at the office, through the same form pilgrims use. */
export default async function OfficeBooking({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const today = qatarDate(new Date())
  const [open, params] = await Promise.all([listOpenTrips(db, today), searchParams])
  const trip = open.find((t) => t.id === params.trip) ?? open[0]
  if (!trip) {
    return (
      <main className="adm-main" data-title="حجز جديد">
        <a className="adm-link adm-back" href="/admin/bookings">→ المسجلون</a>
        <header className="adm-top"><div><h1 className="h">حجز جديد</h1></div></header>
        <p className="adm-empty">لا توجد رحلة مفتوحة للتسجيل الآن. افتح رحلة أو مدّد آخر موعد للتسجيل من «الرحلات».</p>
      </main>
    )
  }
  const [prices, settings, taken] = await Promise.all([getPriceTable(db, trip.id), getSettings(db), seatsTaken(db, trip.id)])
  return (
    <div className="adm-main office-booking" data-title="حجز جديد">
      <a className="adm-link adm-back" href={`/admin/bookings?trip=${trip.id}`}>→ المسجلون</a>
      <p className="office-note">تسجيل من المكتب · {trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p>
      {/* The form's words come from the dictionaries (ADR-011); the office always uses it in Arabic. */}
      <I18nProvider locale="ar" messages={{ ...pickMessages('ar', ['common']), ...registerMessages('ar') }}>
      <RegisterForm
        office
        key={trip.id}
        trip={{ id: trip.id, departDate: trip.depart_date, dates: dateRange(trip.depart_date, trip.return_date), holdHours: trip.hold_hours }}
        prices={prices}
        seatsLeft={Math.max(0, capacity(trip) - taken)}
        group={trip.group_min && trip.group_off ? { min: trip.group_min, off: trip.group_off } : null}
        today={today}
        guard={await issueFormToken(await signingKey(db), new Date())}
        pay={{ phone: settings.phone ?? '', cr: settings.fawran_cr ?? '', companyEn: settings.company_name_en ?? '', channel: settings.whatsapp_channel ?? '' }}
      />
      </I18nProvider>
    </div>
  )
}
