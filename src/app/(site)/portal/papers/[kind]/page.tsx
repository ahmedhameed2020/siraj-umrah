import { notFound, redirect } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ConfirmationPaper, OriginalsPaper, StatementPaper } from '@/components/papers/Papers'
import { getDb } from '@/lib/env'
import { confirmation, originalsReceipt, statement } from '@/lib/papers'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'أوراقي' }

/** The signed-in pilgrim's own papers: their booking only, with their own money on it. */
export default async function PortalPaper({ params }: { params: Promise<{ kind: string }> }) {
  const db = await getDb()
  const id = await getPilgrimBooking(db)
  if (!id) redirect('/login')
  const { kind } = await params
  const settings = await getSettings(db)
  const back = { href: '/portal/wallet#papers', label: 'رجوع إلى حافظتي' }
  if (kind === 'confirmation') { const c = await confirmation(db, id); if (!c) notFound(); return <PaperPage back={back}><ConfirmationPaper c={c} settings={settings} withMoney /></PaperPage> }
  if (kind === 'statement') { const s = await statement(db, id); if (!s) notFound(); return <PaperPage back={back}><StatementPaper s={s} settings={settings} /></PaperPage> }
  if (kind === 'originals') { const o = await originalsReceipt(db, id); if (!o) notFound(); return <PaperPage back={back}><OriginalsPaper o={o} settings={settings} /></PaperPage> }
  notFound()
}
