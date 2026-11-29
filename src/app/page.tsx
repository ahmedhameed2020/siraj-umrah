import { getDb } from '@/lib/env'
import { getOpenTrip } from '@/lib/trips'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const trip = await getOpenTrip(await getDb())
  return (
    <main className="wrap rise" style={{ padding: '72px 24px', textAlign: 'center' }}>
      <h1 className="h" style={{ fontSize: 44, color: 'var(--maroon)' }}>حملة سراج الحرمين للعمرة</h1>
      {trip ? (
        <p>
          {trip.name} · من {trip.price_no_visa} ريال
        </p>
      ) : (
        <p>لا توجد رحلة مفتوحة للحجز الآن.</p>
      )}
      <p style={{ color: 'var(--muted)' }}>الموقع قيد الإنشاء.</p>
    </main>
  )
}
