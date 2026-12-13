import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { GuardCard } from '@/components/GuardCard'
import { PortalWallet } from '@/components/PortalWallet'
import { DocumentUploads } from '@/components/register/DocumentUploads'
import { getDb } from '@/lib/env'
import { guardCard } from '@/lib/lost'
import { getPortal } from '@/lib/portal'
import type { VisaStatus } from '@/lib/portalStage'
import { ORIGINAL_NAMES } from '@/lib/papers'
import { bookingContracts } from '@/lib/contracts'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getWallet } from '@/lib/wallet'
import { getTr } from '@/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.wallet') }
}
export const dynamic = 'force-dynamic'

/**
 * «حافظتي» (ADR-010): the passes with their boarding codes, visa files, documents to upload, the trip sheet,
 * receipts and papers, and the card for a guard. Cached by the service worker for use at the Haram.
 */
export default async function WalletPage({ searchParams }: { searchParams: Promise<{ doc?: string }> }) {
  const db = await getDb()
  const { t, fmt } = await getTr()
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const { bookingId, pilgrimId } = session
  const [portal, wallet, settings, refunds, held, everHeld, card, q, contracts] = await Promise.all([
    getPortal(db, bookingId), getWallet(db, bookingId), getSettings(db),
    db.all<{ id: string; amount: number }>('SELECT id, amount FROM refunds WHERE booking_id = ? ORDER BY created_at', bookingId),
    db.all<{ kind: keyof typeof ORIGINAL_NAMES; name_ar: string }>(
      'SELECT o.kind, p.name_ar FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ? AND o.returned_at IS NULL ORDER BY p.is_lead DESC, o.received_at', bookingId),
    db.first('SELECT 1 AS one FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ?', bookingId).then(Boolean),
    guardCard(db, bookingId, pilgrimId ?? undefined),
    searchParams,
    bookingContracts(db, bookingId),
  ])
  if (!portal) redirect('/login')
  const live = portal.status === 'pending' || portal.status === 'review' || portal.status === 'paid'
  const travels = portal.service !== 'visa_only'

  // The traveller holding the phone first.
  const first = <T extends { id: string }>(list: T[]) => [...list.filter((p) => p.id === pilgrimId), ...list.filter((p) => p.id !== pilgrimId)]
  const ordered = { ...wallet, pilgrims: first(wallet.pilgrims) }
  const visaOf: Record<string, VisaStatus> = Object.fromEntries(portal.pilgrims.filter((p) => p.visa === 'campaign').map((p) => [p.id, p.visa_status]))

  const initial: Record<string, 'done'> = {}
  const notes: Record<string, string> = {}
  let left = 0
  for (const p of portal.pilgrims) for (const [kind, doc] of Object.entries(p.documents)) {
    if (doc && doc.status !== 'unclear') initial[`${p.id}.${kind}`] = 'done'
    else left++
    if (doc?.status === 'unclear') notes[`${p.id}.${kind}`] = doc.note ?? t('portal.wallet.unclear')
  }
  const showPapers = live || portal.paid > 0 || refunds.length > 0 || everHeld
  // Each traveller's contract, the one holding the phone first; a badge until it is agreed to.
  const myContracts = live ? first(contracts.map((c) => ({ ...c, id: c.pilgrim_id }))) : []

  return (
    <div className="home acc acc-portal">
      <div className="acc-head">
        <h1>{t('shell.titles.wallet')}</h1>
        <p>{t('portal.wallet.lead')}</p>
      </div>
      <main className="reg done step portal">
        {q.doc === 'gone' && <p className="reg-warn" role="status">{t('portal.wallet.gone')}</p>}
        {!live && <p className="p-closed">{t('portal.wallet.closed')}</p>}

        {live && <PortalWallet wallet={ordered} number={portal.number} service={portal.service} trip={portal.trip} settings={settings} holderId={pilgrimId} visaOf={visaOf} stamp={fmt.date(new Date(), { weekday: 'long', hour: 'numeric', minute: '2-digit' })} />}

        {live && (
          <details className="p-docs" id="docs" open={left > 0 || q.doc === 'gone'}>
            <summary>{left === 0 ? <>{t('portal.wallet.docsDone')} <span aria-hidden="true">✓</span></> : t('portal.wallet.docs')}<small>{left === 0 ? t('portal.wallet.docsView') : t('portal.wallet.docsLeft', { count: left })}</small></summary>
            <DocumentUploads bookingId={portal.id} pilgrims={first(portal.pilgrims).map(({ id, name_ar, resident, ownVisa }) => ({ id, name_ar, resident, ownVisa }))} initial={initial} notes={notes} />
          </details>
        )}

        {showPapers && (
          <section className="p-papers" id="papers" aria-labelledby="papers-h">
            <h2 id="papers-h">{t('portal.wallet.papers')} <small>{t('portal.wallet.papersHint')}</small></h2>
            <div className="paper-links">
              {myContracts.map((c) => (
                <Link key={c.id} className="back" href={`/portal/contract/${c.id}`}>{t('portal.wallet.contract', { name: c.name_ar })}{!c.accepted_at && <b>{t('portal.wallet.contractPending')}</b>}</Link>
              ))}
              {live && <Link className="back" href="/portal/papers/confirmation">{t('portal.wallet.confirmation')}</Link>}
              {(portal.paid > 0 || refunds.length > 0) && <Link className="back" href="/portal/papers/statement">{t('portal.wallet.statement')}</Link>}
              {(portal.paid > 0 || refunds.length > 0) && <Link className="back" href="/portal/papers/vouchers">{t('portal.wallet.vouchers')}</Link>}
              {refunds.map((r) => <Link key={r.id} className="back" href={`/portal/refunds/${r.id}`}>{t('portal.wallet.refund', { amount: fmt.number(r.amount) })}</Link>)}
              {everHeld && <Link className="back" href="/portal/papers/originals">{t('portal.wallet.originals')}</Link>}
            </div>
            {held.length > 0 && <p className="reg-hint">{t('portal.wallet.held')} {held.map((h) => `${t(`portal.wallet.originalKind.${h.kind}`)} ${h.name_ar}`).join(t('portal.labels.listSep'))}.</p>}
          </section>
        )}

        {live && travels && <GuardCard card={card} id="guard" />}
      </main>
    </div>
  )
}
