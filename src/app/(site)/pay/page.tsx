import type { Metadata } from 'next'
import { CopyButton } from '@/components/CopyButton'
import { SiteFooter } from '@/components/SiteFooter'
import Link from 'next/link'
import { ReceiptForm } from '@/components/pay/ReceiptForm'
import { rich } from '@/components/Rich'
import { getTr, type Tr } from '@/i18n/server'
import { openClaimFor } from '@/lib/claims'
import { getDb } from '@/lib/env'
import { groupIban } from '@/lib/format'
import { whatsappLink } from '@/lib/messages'
import { getPortal } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('site.pay.metaTitle') }
}

/** «18 ديسمبر، 9:30 م» / «18 December, 9:30 pm» in Qatar time. */
const stamp = ({ fmt }: Tr, iso: string) => fmt.date(iso, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true })

export default async function PayPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const tr = await getTr()
  const { t } = tr
  const db = await getDb()
  const [s, bookingId] = await Promise.all([getSettings(db), getPilgrimBooking(db)])
  const portal = bookingId ? await getPortal(db, bookingId) : null
  if (portal) return <SignedInPay tr={tr} settings={s} portal={portal} claim={await openClaimFor(db, portal.id)} flash={await searchParams} />
  const wa = `https://wa.me/${(s.phone ?? '').replace(/\D/g, '')}`
  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <Link className="h-pill" href="/login">{t('shell.titles.portal')}</Link>
      </header>
      <div className="acc-head">
        <h1>{t('site.pay.title')}</h1>
        <p>{t('site.pay.lead')}</p>
      </div>
      <main className="page-narrow bare">

        <section className="pay-card">
          <h2 className="h">{t('site.pay.fawranTitle')}</h2>
          <ol>
            <li>{t('site.pay.fawranStep1')}</li>
            <li>{rich(t('site.pay.fawranStep2'))}</li>
            <li>{t('site.pay.fawranStep3')}</li>
          </ol>
          <div className="pay-value"><span dir="ltr">{s.fawran_cr}</span><CopyButton value={s.fawran_cr ?? ''} /></div>
          <p className="pay-check">{t('site.pay.checkName')}<br /><strong dir="ltr">{s.company_name_en}</strong></p>
        </section>

        <section className="pay-card">
          <h2 className="h">{t('site.pay.ibanTitle')}</h2>
          <p>{t('site.pay.ibanHow')}</p>
          <div className="pay-value iban"><span dir="ltr">{groupIban(s.iban ?? '')}</span><CopyButton value={s.iban ?? ''} /></div>
          <dl className="pay-facts">
            <div><dt>{t('site.pay.company')}</dt><dd>{s.company_name_ar}</dd></div>
            <div><dt>{t('site.pay.bank')}</dt><dd>{s.bank_name}</dd></div>
          </dl>
        </section>

        <section className="pay-card after">
          <h2 className="h">{t('site.pay.afterTitle')}</h2>
          <p>{t('site.pay.afterText')}</p>
          <a className="btn" href={wa}>{t('site.pay.sendWa')}</a>
        </section>

        <p className="note">{t('site.pay.owner', { company: s.company_name_ar ?? '' })}</p>
      </main>
      <SiteFooter settings={s} />
    </div>
  )
}

type PortalData = NonNullable<Awaited<ReturnType<typeof getPortal>>>

/**
 * The signed-in pilgrim's pay screen (ADR-010): what is due, the booking number to quote, the deadline, where to send
 * the money, and the receipt upload. Content only: the pilgrim shell (app bar) comes from the layout.
 */
function SignedInPay({ tr, settings: s, portal, claim, flash }: {
  tr: Tr; settings: Record<string, string>; portal: PortalData
  claim: Awaited<ReturnType<typeof openClaimFor>>; flash: { sent?: string; error?: string }
}) {
  const { t, fmt } = tr
  const due = portal.remaining
  const dueText = due != null ? fmt.number(due) : ''
  const waText = t('site.pay.waText', { amount: due ? dueText : '…', number: portal.number })
  const wa = s.phone ? whatsappLink(s.phone, waText) : null
  const holdAt = portal.status === 'pending' && portal.hold_until ? stamp(tr, portal.hold_until) : null
  const words = {
    file: t('site.pay.file'), amount: t('site.pay.amount'), optional: t('site.pay.optional'), note: t('site.pay.note'),
    send: t('site.pay.send'), sending: t('site.pay.sending'),
    errors: Object.fromEntries((['bad_file', 'too_large', 'invalid', 'closed', 'limit', 'not_found', 'forbidden', 'signed_out', 'network'] as const)
      .map((k) => [k, t(`site.pay.errors.${k}`)])),
  }
  const open = ['pending', 'review', 'paid'].includes(portal.status)
  return (
    <div className="acc acc-page pay-page">
      <main className="page-narrow bare">
        <h1 className="sr-only">{t('shell.titles.pay')}</h1>
        {flash.sent === '1' && <p className="pay-sent" role="status">{t('site.pay.sent')}</p>}

        <section className="pay-card pay-due">
          <h2 className="h">{t('site.pay.due')}</h2>
          {due == null ? <p>{t('site.pay.dueUnset')}</p> : due === 0 ? <p>{t('site.pay.dueNone')}</p> : tr.locale === 'en' ? (
            <p className="pay-amount">{t('site.pay.currency')} <b dir="ltr">{dueText}</b></p>
          ) : (
            <p className="pay-amount"><b dir="ltr">{dueText}</b> {t('site.pay.currency')}</p>
          )}
          <p>{t('site.pay.reference')}</p>
          <div className="pay-value"><span dir="ltr">{portal.number}</span><CopyButton value={portal.number} /></div>
          {holdAt && <p className="pay-check">{t('site.pay.deadline', { at: holdAt })}</p>}
        </section>

        <section className="pay-card">
          <h2 className="h">{t('site.pay.fawranTitle')}</h2>
          <p>{t('site.pay.fawranHow')}</p>
          <div className="pay-value"><span dir="ltr">{s.fawran_cr}</span><CopyButton value={s.fawran_cr ?? ''} /></div>
          <p className="pay-check">{t('site.pay.fawranCheck')} <strong dir="ltr">{s.company_name_en}</strong></p>
        </section>

        <section className="pay-card">
          <h2 className="h">{t('site.pay.ibanTitle')}</h2>
          <div className="pay-value iban"><span dir="ltr">{groupIban(s.iban ?? '')}</span><CopyButton value={s.iban ?? ''} /></div>
          <dl className="pay-facts">
            <div><dt>{t('site.pay.company')}</dt><dd>{s.company_name_ar}</dd></div>
            <div><dt>{t('site.pay.bank')}</dt><dd>{s.bank_name}</dd></div>
          </dl>
        </section>

        {open && (
          <section className="pay-card after" id="receipt">
            <h2 className="h">{t('site.pay.receiptTitle')}</h2>
            {claim && (
              <div className="pay-pending" role="status">
                <strong>{t('site.pay.pending')}</strong>
                <p>{t('site.pay.pendingSince', { at: stamp(tr, claim.created_at) })}</p>
              </div>
            )}
            <p className="reg-hint">{t('site.pay.receiptHint')}</p>
            <ReceiptForm error={flash.error} words={words} />
            {wa && <a className="back" href={wa}>{t('site.pay.waButton')}</a>}
          </section>
        )}
        {!open && wa && <p><a className="btn" href={wa}>{t('site.pay.waButton')}</a></p>}
      </main>
    </div>
  )
}
