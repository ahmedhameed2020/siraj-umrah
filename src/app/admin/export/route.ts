import { exportRows, toCsv } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { getStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export async function GET(request: Request) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return new Response(null, { status: 303, headers: { Location: '/admin/login' } })
  const trip = await pickTrip(db, qatarDate(new Date()), new URL(request.url).searchParams.get('trip'))
  if (!trip) return new Response('لا توجد رحلة', { status: 404 })
  return new Response(toCsv(await exportRows(db, trip.id, staff.role === 'admin')), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="siraj-${trip.depart_date}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
