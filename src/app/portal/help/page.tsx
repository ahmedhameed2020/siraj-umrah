import Link from 'next/link'
import { redirect } from 'next/navigation'
import { GuardCard } from '@/components/GuardCard'
import { PortalLogout } from '@/components/WalletClient'
import { waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { canReportLost, guardCard, openAlertId, supervisorFor } from '@/lib/lost'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const metadata = { title: 'مساعدة' }
export const dynamic = 'force-dynamic'

/** Every word of the screen in one place (Phase 2 adds English and Urdu). */
const WORDS = {
  title: 'مساعدة', lead: 'نحن معك قبل الرحلة وفيها وبعدها.',
  lost: 'تُهت؟ اضغط هنا', lostHint: 'نبلغ مشرف حافلتك بمكانك فورًا', lostOpen: 'بلاغك مفتوح', lostOpenHint: 'اضغط لترسل موقعك أو تختار الباب أو تغلق البلاغ',
  contact: 'تواصل معنا', callSupervisor: (name: string) => `اتصل بالمشرف ${name}`, callOffice: 'اتصل بالمكتب', waOffice: 'راسل المكتب على واتساب',
  waText: (number: string) => `السلام عليكم، أستفسر عن الحجز رقم ${number}`,
  links: 'روابط مفيدة', guide: 'دليل المعتمر', checklist: 'قائمة التجهيز', companion: 'رفيق العمرة', duas: 'الأذكار والأدعية', numbers: 'أرقام مهمة', plan: 'برنامج الرحلة',
  settings: 'الإعدادات', language: 'اللغة', soon: 'قريبًا',
}

const telOf = (n: string) => n.replace(/[^\d+]/g, '')

/**
 * «مساعدة» (ADR-010): «تُهت؟» while the trip is under way, whom to call or message, the guard card, guide links,
 * a language row for Phase 2, and signing out.
 */
export default async function HelpPage() {
  const db = await getDb()
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const { bookingId, pilgrimId } = session
  const now = new Date()
  const [settings, booking, lost, supervisor, card, alertId] = await Promise.all([
    getSettings(db),
    db.first<{ number: string; status: string; service: string; show_schedule: number }>(
      'SELECT b.number, b.status, b.service, t.show_schedule FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?', bookingId),
    canReportLost(db, bookingId, now),
    supervisorFor(db, bookingId, pilgrimId ?? undefined),
    guardCard(db, bookingId, pilgrimId ?? undefined),
    openAlertId(db, bookingId),
  ])
  if (!booking) redirect('/login')
  const office = (settings.phone ?? '').trim()
  const wa = waPhone(office)
  const live = ['pending', 'review', 'paid'].includes(booking.status)
  // supervisorFor falls back to the office: only a real supervisor gets their own button.
  const sup = supervisor && supervisor.phone !== office ? supervisor : null

  return (
    <div className="home acc acc-portal">
      <div className="acc-head">
        <h1>{WORDS.title}</h1>
        <p>{WORDS.lead}</p>
      </div>
      <main className="reg done step portal p-help">
        {lost.ok && (
          <Link className="p-lost" href="/portal/lost">
            <b>{alertId ? WORDS.lostOpen : WORDS.lost}</b>
            <small>{alertId ? WORDS.lostOpenHint : WORDS.lostHint}</small>
          </Link>
        )}

        <section className="p-sum p-help-contact" aria-labelledby="contact-h">
          <h2 id="contact-h">{WORDS.contact}</h2>
          <ul className="p-help-list">
            {sup && <li><a className="btn" href={`tel:${telOf(sup.phone)}`}>{WORDS.callSupervisor(sup.name)}</a></li>}
            {office && <li><a className={sup ? 'back wide' : 'btn'} href={`tel:${telOf(office)}`}>{WORDS.callOffice} <bdi dir="ltr">{office}</bdi></a></li>}
            {wa && <li><a className="back wide" href={`https://wa.me/${wa}?text=${encodeURIComponent(WORDS.waText(booking.number))}`}>{WORDS.waOffice}</a></li>}
          </ul>
        </section>

        {live && booking.service !== 'visa_only' && <GuardCard card={card} id="help-guard" />}

        <nav className="p-sum p-help-links" aria-labelledby="links-h">
          <h2 id="links-h">{WORDS.links}</h2>
          <ul className="p-help-list">
            <li><Link href="/guide">{WORDS.guide}</Link></li>
            <li><Link href="/guide#ready">{WORDS.checklist}</Link></li>
            <li><Link href="/guide/umrah">{WORDS.companion}</Link></li>
            <li><Link href="/guide#duas">{WORDS.duas}</Link></li>
            <li><Link href="/guide#numbers">{WORDS.numbers}</Link></li>
            {!!booking.show_schedule && <li><Link href="/portal/trip">{WORDS.plan}</Link></li>}
          </ul>
        </nav>

        <section className="p-sum p-help-settings" aria-labelledby="settings-h">
          <h2 id="settings-h">{WORDS.settings}</h2>
          <ul className="p-help-list">
            {/* Phase 2 (English, اردو) turns this row on. */}
            <li><span className="p-help-row" aria-disabled="true">{WORDS.language} <small>— {WORDS.soon}</small></span></li>
            <li><PortalLogout /></li>
          </ul>
        </section>
      </main>
    </div>
  )
}
