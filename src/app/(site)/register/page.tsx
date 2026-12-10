import { ComingSoon } from '@/components/ComingSoon'
import { LangSwitcher } from '@/components/LangSwitcher'
import { RegisterForm } from '@/components/register/RegisterForm'
import type { Metadata } from 'next'
import Link from 'next/link'
import { I18nProvider } from '@/i18n/client'
import { registerMessages } from '@/i18n/dict/slices'
import { getTr } from '@/i18n/server'
import { getDb } from '@/lib/env'
import { capacity, type Service } from '@/lib/rules'
import { issueFormToken } from '@/lib/guard'
import { signingKey } from '@/lib/session'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken } from '@/lib/trips'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('site.register.metaTitle') }
}
export const dynamic = 'force-dynamic'

const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ service?: string; trip?: string; code?: string }> }) {
  const { locale, t } = await getTr()
  const db = await getDb()
  const today = qatarDate(new Date())
  const [open, params] = await Promise.all([listOpenTrips(db, today), searchParams])
  const trip = open.find((t) => t.id === params.trip) ?? open[0]
  if (!trip) {
    return <ComingSoon title={t('site.register.closedTitle')} text={t('site.register.closedText')} />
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
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <Link className="h-pill" href="/login">{t('shell.titles.portal')}</Link>
      </header>
      <LangSwitcher back={back} className="lang-top" />
      <I18nProvider locale={locale} messages={registerMessages(locale)}>
      <RegisterForm
        trip={{ id: trip.id, departDate: trip.depart_date, returnDate: trip.return_date, dates: '', holdHours: trip.hold_hours }}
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
      </I18nProvider>
    </div>
  )
}
