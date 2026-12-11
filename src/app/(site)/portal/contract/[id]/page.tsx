import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { ContractPaper } from '@/components/papers/ContractPaper'
import { PaperPage } from '@/components/papers/PaperPage'
import { contract } from '@/lib/contracts'
import { getDb } from '@/lib/env'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('portal.contract.title') }
}

/** One traveller's contract on the signed-in booking, with the one big button to agree to it. */
export default async function PortalContract({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const db = await getDb()
  const { t } = await getTr()
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const [{ id }, q] = await Promise.all([params, searchParams])
  const [c, settings] = await Promise.all([contract(db, session.bookingId, id), getSettings(db)])
  if (!c) notFound()
  const labels = { print: t('portal.papers.print'), whatsapp: t('portal.papers.whatsapp') }
  const live = c.booking.status !== 'cancelled' && c.booking.status !== 'expired'
  return (
    <PaperPage back={{ href: '/portal/wallet#papers', label: t('portal.papers.back') }} labels={labels}>
      {live && !c.accepted && (
        <form method="post" action="/portal/do/contract-accept" className="ct-accept top">
          <input type="hidden" name="pilgrimId" value={c.pilgrim.id} />
          <p>{t('portal.contract.ask')}</p>
          <button type="submit">{t('portal.contract.accept')}</button>
          <p className="reg-hint">{t('portal.contract.wrong')}</p>
        </form>
      )}
      {c.accepted && q.done && <p className="ct-accept top done" role="status">{t('portal.contract.done')}</p>}
      <ContractPaper c={c} settings={settings} withMoney />
      {live && !c.accepted && (
        <form method="post" action="/portal/do/contract-accept" className="ct-accept">
          <input type="hidden" name="pilgrimId" value={c.pilgrim.id} />
          <button type="submit">{t('portal.contract.accept')}</button>
        </form>
      )}
    </PaperPage>
  )
}
