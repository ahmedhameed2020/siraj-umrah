import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { PrintButton } from '@/components/PrintButton'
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
    <main className="roster receipt-page">
      <div className="roster-tools">
        <Link className="adm-link" href="/portal#wallet">→ رجوع إلى حافظتي</Link>
        <PrintButton label="طباعة / حفظ PDF" />
      </div>
      <ReceiptCard r={r} settings={settings} />
    </main>
  )
}
