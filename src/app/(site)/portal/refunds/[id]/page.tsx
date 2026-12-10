import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { RefundPaper } from '@/components/papers/Papers'
import { getDb } from '@/lib/env'
import { refundReceipt } from '@/lib/papers'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إيصال استرداد' }

export default async function PortalRefund({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const [r, settings] = await Promise.all([refundReceipt(db, (await params).id), getSettings(db)])
  if (!r || r.booking_id !== bookingId) notFound()
  return <PaperPage back={{ href: '/portal/wallet#papers', label: 'رجوع إلى حافظتي' }}><RefundPaper r={r} settings={settings} /></PaperPage>
}
