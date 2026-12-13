import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ConfirmationPaper, OriginalsPaper } from '@/components/papers/Papers'
import { StatementVoucher, VoucherBook } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { confirmation, originalsReceipt, statement, voucherBook } from '@/lib/papers'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.papers') }
}

/** The signed-in pilgrim's own papers: their booking only, with their own money on it. */
export default async function PortalPaper({ params }: { params: Promise<{ kind: string }> }) {
  const db = await getDb()
  const { t } = await getTr()
  const labels = { print: t('portal.papers.print'), whatsapp: t('portal.papers.whatsapp') }
  const id = await getPilgrimBooking(db)
  if (!id) redirect('/login')
  const { kind } = await params
  const settings = await getSettings(db)
  const back = { href: '/portal/wallet#papers', label: t('portal.papers.back') }
  if (kind === 'confirmation') { const c = await confirmation(db, id); if (!c) notFound(); return <PaperPage back={back} labels={labels}><ConfirmationPaper c={c} settings={settings} withMoney /></PaperPage> }
  if (kind === 'statement') { const s = await statement(db, id); if (!s) notFound(); return <PaperPage back={back} labels={labels}><StatementVoucher s={s} settings={settings} links="portal" /></PaperPage> }
  if (kind === 'vouchers') { const v = await voucherBook(db, id); if (!v) notFound(); return <PaperPage back={back} labels={labels}><VoucherBook receipts={v.receipts} refunds={v.refunds} settings={settings} /></PaperPage> }
  if (kind === 'originals') { const o = await originalsReceipt(db, id); if (!o) notFound(); return <PaperPage back={back} labels={labels}><OriginalsPaper o={o} settings={settings} /></PaperPage> }
  notFound()
}
