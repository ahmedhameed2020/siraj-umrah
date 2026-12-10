import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { listCampaigns } from '@/lib/customers'
import { CouponForm } from '../CouponForm'
import { COUPON_ERRORS } from '../errors'
import { Notice, PageHead } from '@/components/form/Form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كوبون جديد' }

export default async function NewCoupon({ searchParams }: { searchParams: Promise<{ error?: string; campaign?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const { error } = await searchParams
  const today = qatarDate(new Date())
  const [trips, campaigns] = await Promise.all([listTrips(db), listCampaigns(db)])
  return (
    <main className="adm-main crm-page">
      <PageHead back={{ href: '/admin/discounts', label: 'الخصومات' }} title="كوبون جديد" sub="اكتبه في إعلان الرحلة، ويكتبه المعتمر في استمارة الحجز أو يكتبه له الموظف." />
      {error && <Notice tone="bad">{COUPON_ERRORS[error] ?? 'راجع البيانات.'}</Notice>}
      <CouponForm c={null} used={false}
        trips={trips.filter((t) => t.return_date >= today).map((t) => ({ id: t.id, label: `${t.name} · ${dayMonth(t.depart_date)}` }))}
        campaigns={campaigns.map((k) => ({ id: k.id, name: k.name }))} />
    </main>
  )
}
