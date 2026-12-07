import Link from 'next/link'
import { BulkResults } from '@/components/BulkResults'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { permissionsOf } from '@/lib/permissions'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { applicationsForTrip } from '@/lib/visaApps'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تسجيل الردود دفعة واحدة' }

export default async function BulkResultsPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  const back = trip ? `/admin/visa?trip=${trip.id}&s=submitted` : '/admin/visa'
  if (!(await featureState(db)).visaCentre || !(await permissionsOf(db, staff)).has('visa.verify') || !trip) {
    return <main className="adm-main"><p className="adm-empty">ليست لديك صلاحية تسجيل الردود. <Link href="/admin/visa">ارجع إلى مركز التأشيرات</Link></p></main>
  }
  const apps = (await applicationsForTrip(db, trip.id)).filter((a) => a.status === 'submitted')
  return (
    <main className="adm-main">
      <Link className="adm-back" href={back}>← مركز التأشيرات</Link>
      <header className="adm-top"><div><h1 className="h">سجّل الردود دفعة واحدة</h1><p>{trip.name}، {apps.length} طلبات مقدَّمة تنتظر الرد</p></div></header>
      {apps.length === 0
        ? <p className="adm-empty">لا طلبات مقدَّمة تنتظر الرد في هذه الرحلة.</p>
        : <section className="adm-form"><BulkResults apps={apps.map((a) => ({ id: a.id, reference: a.reference, name_ar: a.name_ar }))} back={back} /></section>}
    </main>
  )
}
