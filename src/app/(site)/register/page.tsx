import { ComingSoon } from '@/components/ComingSoon'
import { LangSwitcher } from '@/components/LangSwitcher'
import { RegisterForm } from '@/components/register/RegisterForm'
import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { capacity, type Service } from '@/lib/rules'
import { issueFormToken } from '@/lib/guard'
import { signingKey } from '@/lib/session'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken } from '@/lib/trips'

export const metadata = { title: 'التسجيل' }
export const dynamic = 'force-dynamic'

const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ service?: string; trip?: string; code?: string }> }) {
  const db = await getDb()
  const today = qatarDate(new Date())
  const [open, params] = await Promise.all([listOpenTrips(db, today), searchParams])
  const trip = open.find((t) => t.id === params.trip) ?? open[0]
  if (!trip) {
    return <ComingSoon title="التسجيل مغلق الآن" text="لا توجد رحلة مفتوحة للتسجيل في هذه اللحظة. اتصل بنا أو راسلنا على واتساب." />
  }
  const [prices, settings, taken] = await Promise.all([getPriceTable(db, trip.id), getSettings(db), seatsTaken(db, trip.id)])
  const guard = await issueFormToken(await signingKey(db), new Date())
  const wanted = SERVICES.find((s) => s === params.service)
  // The switcher brings the visitor back to the same trip, service and invite code.
  const query = new URLSearchParams(Object.entries({ trip: params.trip, service: params.service, code: params.code }).filter((e): e is [string, string] => !!e[1])).toString()
  const back = `/register${query ? `?${query}` : ''}`
  return (
    <div className="home acc acc-reg">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>
      <LangSwitcher back={back} className="lang-top" />
      <RegisterForm
        trip={{ id: trip.id, departDate: trip.depart_date, dates: dateRange(trip.depart_date, trip.return_date), holdHours: trip.hold_hours }}
        key={trip.id}
        prices={prices}
        seatsLeft={Math.max(0, capacity(trip) - taken)}
        group={trip.group_min && trip.group_off ? { min: trip.group_min, off: trip.group_off } : null}
        today={today}
        initialService={wanted}
        initialCode={(params.code ?? '').replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 24)}
        guard={guard}
        pay={{ phone: settings.phone ?? '', cr: settings.fawran_cr ?? '', companyEn: settings.company_name_en ?? '', channel: settings.whatsapp_channel ?? '' }}
      />
    </div>
  )
}
