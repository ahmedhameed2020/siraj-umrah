import { ComingSoon } from '@/components/ComingSoon'
import { RegisterForm } from '@/components/register/RegisterForm'
import { SiteHeader } from '@/components/SiteHeader'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { capacity, type Service } from '@/lib/rules'
import { getOpenTrip, getPriceTable, getSettings, qatarDate, seatsTaken } from '@/lib/trips'

export const metadata = { title: 'التسجيل' }
export const dynamic = 'force-dynamic'

const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const db = await getDb()
  const trip = await getOpenTrip(db)
  const today = qatarDate(new Date())
  if (!trip || today > trip.register_until) {
    return <ComingSoon title="التسجيل مغلق الآن" text="لا توجد رحلة مفتوحة للتسجيل في هذه اللحظة. اتصل بنا أو راسلنا على واتساب." />
  }
  const [prices, settings, taken, params] = await Promise.all([getPriceTable(db, trip.id), getSettings(db), seatsTaken(db, trip.id), searchParams])
  const wanted = SERVICES.find((s) => s === params.service)
  return (
    <>
      <SiteHeader mini phone={settings.phone} />
      <RegisterForm
        trip={{ id: trip.id, departDate: trip.depart_date, dates: dateRange(trip.depart_date, trip.return_date) }}
        prices={prices}
        seatsLeft={Math.max(0, capacity(trip) - taken)}
        today={today}
        initialService={wanted}
        pay={{ phone: settings.phone ?? '', cr: settings.fawran_cr ?? '', companyEn: settings.company_name_en ?? '' }}
      />
    </>
  )
}
