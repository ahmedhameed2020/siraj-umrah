import { notFound, redirect } from 'next/navigation'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Where the code on a pilgrim's card leads when read with the phone's own camera: that pilgrim on the boarding screen. */
export default async function CardCode({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const { id } = await params
  const found = await db.first<{ trip_id: string }>('SELECT b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?', id)
  if (!found) notFound()
  redirect(`/admin/boarding?trip=${encodeURIComponent(found.trip_id)}&p=${encodeURIComponent(id)}`)
}
