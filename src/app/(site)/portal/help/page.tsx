import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { GuardCard } from '@/components/GuardCard'
import { NotifySettings } from '@/components/NotifySettings'
import { LangSwitcher } from '@/components/LangSwitcher'
import { PortalLogout } from '@/components/WalletClient'
import { waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { canReportLost, guardCard, openAlertId, supervisorFor } from '@/lib/lost'
import { getPilgrimSession } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getTr } from '@/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.help') }
}
export const dynamic = 'force-dynamic'

const telOf = (n: string) => n.replace(/[^\d+]/g, '')

/**
 * «مساعدة» (ADR-010): «تُهت؟» while the trip is under way, whom to call or message, the guard card, guide links,
 * the language switcher (ADR-011), and signing out.
 */
export default async function HelpPage() {
  const db = await getDb()
  const { t } = await getTr()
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
        <h1>{t('shell.titles.help')}</h1>
        <p>{t('portal.help.lead')}</p>
      </div>
      <main className="reg done step portal p-help">
        {lost.ok && (
          <Link className="p-lost" href="/portal/lost">
            <b>{alertId ? t('portal.help.lostOpen') : t('portal.help.lost')}</b>
            <small>{alertId ? t('portal.help.lostOpenHint') : t('portal.help.lostHint')}</small>
          </Link>
        )}

        <section className="p-sum p-help-contact" aria-labelledby="contact-h">
          <h2 id="contact-h">{t('portal.help.contact')}</h2>
          <ul className="p-help-list">
            {sup && <li><a className="btn" href={`tel:${telOf(sup.phone)}`}>{t('portal.help.callSupervisor', { name: sup.name })}</a></li>}
            {office && <li><a className={sup ? 'back wide' : 'btn'} href={`tel:${telOf(office)}`}>{t('portal.help.callOffice')} <bdi dir="ltr">{office}</bdi></a></li>}
            {wa && <li><a className="back wide" href={`https://wa.me/${wa}?text=${encodeURIComponent(t('portal.help.waText', { number: booking.number }))}`}>{t('portal.help.waOffice')}</a></li>}
          </ul>
        </section>

        {live && booking.service !== 'visa_only' && <GuardCard card={card} id="help-guard" />}

        <nav className="p-sum p-help-links" aria-labelledby="links-h">
          <h2 id="links-h">{t('portal.help.links')}</h2>
          <ul className="p-help-list">
            <li><Link href="/guide">{t('portal.help.guide')}</Link></li>
            <li><Link href="/guide#ready">{t('portal.help.checklist')}</Link></li>
            <li><Link href="/guide/umrah">{t('portal.help.companion')}</Link></li>
            <li><Link href="/guide#duas">{t('portal.help.duas')}</Link></li>
            <li><Link href="/guide#numbers">{t('portal.help.numbers')}</Link></li>
            {!!booking.show_schedule && <li><Link href="/portal/trip">{t('portal.help.plan')}</Link></li>}
          </ul>
        </nav>

        <section className="p-sum p-help-settings" aria-labelledby="settings-h">
          <h2 id="settings-h">{t('portal.help.settings')}</h2>
          <ul className="p-help-list">
            <NotifySettings />
            <li className="p-help-lang"><span className="p-help-row">{t('common.lang.label')}</span><LangSwitcher back="/portal/help" /></li>
            <li><PortalLogout /></li>
          </ul>
        </section>
      </main>
    </div>
  )
}
