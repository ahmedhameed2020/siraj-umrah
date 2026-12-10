import Link from 'next/link'
import { redirect } from 'next/navigation'
import { GuardCard } from '@/components/GuardCard'
import { PortalWallet } from '@/components/PortalWallet'
import { DocumentUploads } from '@/components/register/DocumentUploads'
import { getDb } from '@/lib/env'
import { money } from '@/lib/format'
import { guardCard } from '@/lib/lost'
import { getPortal } from '@/lib/portal'
import type { VisaStatus } from '@/lib/portalStage'
import { ORIGINAL_NAMES } from '@/lib/papers'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getWallet } from '@/lib/wallet'

export const metadata = { title: 'حافظتي' }
export const dynamic = 'force-dynamic'

/** Every word of the screen in one place (Phase 2 adds English and Urdu). */
const WORDS = {
  title: 'حافظتي', lead: 'كل ما تحتاجه في الرحلة في مكان واحد، ويفتح حتى بلا إنترنت.',
  gone: 'لم نجد هذا المستند. ربما استبدله المكتب بنسخة أحدث: تجده في القائمة أدناه.',
  docs: 'المستندات', docsDone: 'المستندات كاملة', docsLeft: (n: number) => `${n} ${n === 1 ? 'صورة باقية' : n === 2 ? 'صورتان باقيتان' : 'صور باقية'}`,
  papers: 'أوراقي', papersHint: 'اطبعها أو احفظها PDF',
  confirmation: 'تأكيد الحجز', statement: 'كشف الحساب', refund: (amount: number) => `إيصال استرداد ${money(amount)}`, originals: 'إيصال المستندات الأصلية',
  held: 'عند المكتب الآن:',
  closed: 'هذا الحجز مغلق. أوراقك المالية باقية هنا.',
}

const stampOf = (now: Date) => now.toLocaleString('ar-QA-u-nu-latn', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })

/**
 * «حافظتي» (ADR-010): the passes with their boarding codes, visa files, documents to upload, the trip sheet,
 * receipts and papers, and the card for a guard. Cached by the service worker for use at the Haram.
 */
export default async function WalletPage({ searchParams }: { searchParams: Promise<{ doc?: string }> }) {
  const db = await getDb()
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const { bookingId, pilgrimId } = session
  const [portal, wallet, settings, refunds, held, everHeld, card, q] = await Promise.all([
    getPortal(db, bookingId), getWallet(db, bookingId), getSettings(db),
    db.all<{ id: string; amount: number }>('SELECT id, amount FROM refunds WHERE booking_id = ? ORDER BY created_at', bookingId),
    db.all<{ kind: keyof typeof ORIGINAL_NAMES; name_ar: string }>(
      'SELECT o.kind, p.name_ar FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ? AND o.returned_at IS NULL ORDER BY p.is_lead DESC, o.received_at', bookingId),
    db.first('SELECT 1 AS one FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ?', bookingId).then(Boolean),
    guardCard(db, bookingId, pilgrimId ?? undefined),
    searchParams,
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
    if (doc?.status === 'unclear') notes[`${p.id}.${kind}`] = doc.note ?? 'الصورة غير واضحة'
  }
  const showPapers = live || portal.paid > 0 || refunds.length > 0 || everHeld

  return (
    <div className="home acc acc-portal">
      <div className="acc-head">
        <h1>{WORDS.title}</h1>
        <p>{WORDS.lead}</p>
      </div>
      <main className="reg done step portal">
        {q.doc === 'gone' && <p className="reg-warn" role="status">{WORDS.gone}</p>}
        {!live && <p className="p-closed">{WORDS.closed}</p>}

        {live && <PortalWallet wallet={ordered} number={portal.number} service={portal.service} trip={portal.trip} settings={settings} holderId={pilgrimId} visaOf={visaOf} stamp={stampOf(new Date())} />}

        {live && (
          <details className="p-docs" id="docs" open={left > 0 || q.doc === 'gone'}>
            <summary>{left === 0 ? <>{WORDS.docsDone} <span aria-hidden="true">✓</span></> : WORDS.docs}<small>{left === 0 ? 'عرض أو تغيير' : WORDS.docsLeft(left)}</small></summary>
            <DocumentUploads bookingId={portal.id} pilgrims={first(portal.pilgrims).map(({ id, name_ar, resident, ownVisa }) => ({ id, name_ar, resident, ownVisa }))} initial={initial} notes={notes} />
          </details>
        )}

        {showPapers && (
          <section className="p-papers" id="papers" aria-labelledby="papers-h">
            <h2 id="papers-h">{WORDS.papers} <small>{WORDS.papersHint}</small></h2>
            <div className="paper-links">
              {live && <Link className="back" href="/portal/papers/confirmation">{WORDS.confirmation}</Link>}
              {(portal.paid > 0 || refunds.length > 0) && <Link className="back" href="/portal/papers/statement">{WORDS.statement}</Link>}
              {refunds.map((r) => <Link key={r.id} className="back" href={`/portal/refunds/${r.id}`}>{WORDS.refund(r.amount)}</Link>)}
              {everHeld && <Link className="back" href="/portal/papers/originals">{WORDS.originals}</Link>}
            </div>
            {held.length > 0 && <p className="reg-hint">{WORDS.held} {held.map((h) => `${ORIGINAL_NAMES[h.kind]} ${h.name_ar}`).join('، ')}.</p>}
          </section>
        )}

        {live && travels && <GuardCard card={card} id="guard" />}
      </main>
    </div>
  )
}
