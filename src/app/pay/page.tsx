import type { Metadata } from 'next'
import { CopyButton } from '@/components/CopyButton'
import { SiteFooter } from '@/components/SiteFooter'
import Link from 'next/link'
import { ReceiptForm } from '@/components/pay/ReceiptForm'
import { openClaimFor } from '@/lib/claims'
import { getDb } from '@/lib/env'
import { groupIban, money, qatarStamp } from '@/lib/format'
import { whatsappLink } from '@/lib/messages'
import { getPortal } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { PAY_WORDS as W } from './words'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'طريقة سداد الرسوم' }

export default async function PayPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const db = await getDb()
  const [s, bookingId] = await Promise.all([getSettings(db), getPilgrimBooking(db)])
  const portal = bookingId ? await getPortal(db, bookingId) : null
  if (portal) return <SignedInPay settings={s} portal={portal} claim={await openClaimFor(db, portal.id)} flash={await searchParams} />
  const wa = `https://wa.me/${(s.phone ?? '').replace(/\D/g, '')}`
  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>
      <div className="acc-head">
        <h1>طريقة سداد الرسوم</h1>
        <p>حوّل المبلغ بإحدى الطريقتين، ثم أرسل لنا صورة التحويل على واتساب.</p>
      </div>
      <main className="page-narrow bare">

        <section className="pay-card">
          <h2 className="h">١ · خدمة «فورًا» برقم السجل التجاري</h2>
          <ol>
            <li>افتح «فورًا» في تطبيق بنكك.</li>
            <li>اختر خانة <strong>الأعمال أو الشركات</strong>، وليس الأفراد.</li>
            <li>اكتب رقم السجل التجاري:</li>
          </ol>
          <div className="pay-value"><span dir="ltr">{s.fawran_cr}</span><CopyButton value={s.fawran_cr ?? ''} /></div>
          <p className="pay-check">قبل التأكيد، تأكد أن الاسم الظاهر هو:<br /><strong dir="ltr">{s.company_name_en}</strong></p>
        </section>

        <section className="pay-card">
          <h2 className="h">٢ · التحويل على الآيبان</h2>
          <p>عن طريق «فورًا» بالآيبان، أو تحويل بنكي عادي.</p>
          <div className="pay-value iban"><span dir="ltr">{groupIban(s.iban ?? '')}</span><CopyButton value={s.iban ?? ''} /></div>
          <dl className="pay-facts">
            <div><dt>اسم الشركة</dt><dd>{s.company_name_ar}</dd></div>
            <div><dt>البنك</dt><dd>{s.bank_name}</dd></div>
          </dl>
        </section>

        <section className="pay-card after">
          <h2 className="h">بعد التحويل</h2>
          <p>أرسل لقطة شاشة التحويل أو صورة الإيصال على واتساب، ونؤكد لك الحجز. نرد على مدار الساعة.</p>
          <a className="btn" href={wa}>أرسل الإيصال على واتساب</a>
        </section>

        <p className="note">اسم الحساب «{s.company_name_ar}» هو الشركة المالكة لحملة سراج الحرمين للعمرة.</p>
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
function SignedInPay({ settings: s, portal, claim, flash }: {
  settings: Record<string, string>; portal: PortalData
  claim: Awaited<ReturnType<typeof openClaimFor>>; flash: { sent?: string; error?: string }
}) {
  const due = portal.remaining
  const dueText = due != null ? money(due) : ''
  const waText = W.waText(due ? dueText : '…', portal.number)
  const wa = s.phone ? whatsappLink(s.phone, waText) : null
  const holdAt = portal.status === 'pending' && portal.hold_until ? qatarStamp(portal.hold_until) : null
  const open = ['pending', 'review', 'paid'].includes(portal.status)
  return (
    <div className="acc acc-page pay-page">
      <main className="page-narrow bare">
        <h1 className="sr-only">{W.title}</h1>
        {flash.sent === '1' && <p className="pay-sent" role="status">{W.sent}</p>}

        <section className="pay-card pay-due">
          <h2 className="h">{W.due}</h2>
          {due == null ? <p>{W.dueUnset}</p> : due === 0 ? <p>{W.dueNone}</p> : (
            <p className="pay-amount"><b dir="ltr">{dueText}</b> {W.currency}</p>
          )}
          <p>{W.reference}</p>
          <div className="pay-value"><span dir="ltr">{portal.number}</span><CopyButton value={portal.number} /></div>
          {holdAt && <p className="pay-check">{W.deadline(holdAt)}</p>}
        </section>

        <section className="pay-card">
          <h2 className="h">{W.fawranTitle}</h2>
          <p>{W.fawranHow}</p>
          <div className="pay-value"><span dir="ltr">{s.fawran_cr}</span><CopyButton value={s.fawran_cr ?? ''} /></div>
          <p className="pay-check">{W.fawranCheck} <strong dir="ltr">{s.company_name_en}</strong></p>
        </section>

        <section className="pay-card">
          <h2 className="h">{W.ibanTitle}</h2>
          <div className="pay-value iban"><span dir="ltr">{groupIban(s.iban ?? '')}</span><CopyButton value={s.iban ?? ''} /></div>
          <dl className="pay-facts">
            <div><dt>{W.company}</dt><dd>{s.company_name_ar}</dd></div>
            <div><dt>{W.bank}</dt><dd>{s.bank_name}</dd></div>
          </dl>
        </section>

        {open && (
          <section className="pay-card after" id="receipt">
            <h2 className="h">{W.receiptTitle}</h2>
            {claim && (
              <div className="pay-pending" role="status">
                <strong>{W.pending}</strong>
                <p>{W.pendingSince(qatarStamp(claim.created_at))}</p>
              </div>
            )}
            <p className="reg-hint">{W.receiptHint}</p>
            <ReceiptForm error={flash.error} />
            {wa && <a className="back" href={wa}>{W.waButton}</a>}
          </section>
        )}
        {!open && wa && <p><a className="btn" href={wa}>{W.waButton}</a></p>}
      </main>
    </div>
  )
}
