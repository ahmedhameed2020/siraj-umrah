import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { PaymentVoucher } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { refundReceipt } from '@/lib/papers'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.refund') }
}

export default async function PortalRefund({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  const { t } = await getTr()
  const labels = { print: t('portal.papers.print'), whatsapp: t('portal.papers.whatsapp') }
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const [r, settings] = await Promise.all([refundReceipt(db, (await params).id), getSettings(db)])
  if (!r || r.booking_id !== bookingId) notFound()
  return <PaperPage back={{ href: '/portal/wallet#papers', label: t('portal.papers.back') }} labels={labels}><PaymentVoucher r={r} settings={settings} /></PaperPage>
}
