import { toCsv } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { permissionsOf } from '@/lib/permissions'
import { getStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { batchSheet } from '@/lib/visaReport'

/** The batch sheet as a CSV that Excel opens in Arabic (it starts with a byte-order mark). */
export async function GET(request: Request) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return new Response(null, { status: 303, headers: { Location: '/admin/login' } })
  if (!(await featureState(db)).visaCentre || !(await permissionsOf(db, staff)).has('visa.view')) return new Response('ليست لديك صلاحية', { status: 403 })
  const url = new URL(request.url)
  const trip = await pickTrip(db, qatarDate(new Date()), url.searchParams.get('trip'))
  if (!trip) return new Response('لا توجد رحلة', { status: 404 })
  const batchId = url.searchParams.get('batch')
  const batch = batchId ? await db.first<{ id: string }>('SELECT id FROM visa_batches WHERE id = ? AND trip_id = ?', batchId, trip.id) : null
  return new Response(toCsv(await batchSheet(db, trip.id, batch?.id ?? null)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="visa-${trip.depart_date}${batch ? `-${batch.id.slice(0, 6)}` : ''}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
