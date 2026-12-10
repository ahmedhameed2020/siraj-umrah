import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ReceiptCard } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'
import { walletReceipt } from '@/lib/wallet'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.receipt') }
}

/** A receipt from the pilgrim's wallet: their own booking only. */
export default async function PortalReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const { t } = await getTr()
  const labels = { print: t('portal.papers.print'), whatsapp: t('portal.papers.whatsapp') }
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const [r, settings] = await Promise.all([walletReceipt(db, bookingId, (await params).id), getSettings(db)])
  if (!r) notFound()
  return (
    <PaperPage back={{ href: '/portal/wallet#papers', label: t('portal.papers.back') }} labels={labels}>
      <ReceiptCard r={r} settings={settings} />
    </PaperPage>
  )
}
