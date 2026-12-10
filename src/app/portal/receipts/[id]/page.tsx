import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ReceiptCard } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { walletReceipt } from '@/lib/wallet'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إيصال استلام' }

/** A receipt from the pilgrim's wallet: their own booking only. */
export default async function PortalReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const [r, settings] = await Promise.all([walletReceipt(db, bookingId, (await params).id), getSettings(db)])
  if (!r) notFound()
  return (
    <PaperPage back={{ href: '/portal/wallet#papers', label: 'رجوع إلى حافظتي' }}>
      <ReceiptCard r={r} settings={settings} />
    </PaperPage>
  )
}
