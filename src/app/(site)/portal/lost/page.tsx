import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LostLocate } from '@/components/LostLocate'
import { GuardCard } from '@/components/GuardCard'
import { waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { getTr } from '@/i18n/server'
import { GATES, GATE_NAMES, canReportLost, cityToday, guardCard, isGateKey, openAlerts, supervisorFor, supervisorText } from '@/lib/lost'
import { getPilgrimSession } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.lost') }
}

const ERRORS = ['limit', 'invalid', 'not_during', 'gate'] as const

const telOf = (n?: string | null) => (n ? n.replace(/[^\d+]/g, '') : '')

/** «تُهت؟»: one big button that tells the bus supervisor, then the ways to be found, and a card to show a guard. */
export default async function LostPage({ searchParams }: { searchParams: Promise<{ sent?: string; gate?: string; error?: string }> }) {
  const { locale, t } = await getTr()
  const db = await getDb()
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const { bookingId } = session
  const now = new Date()
  const can = await canReportLost(db, bookingId, now)
  if (!can.ok) redirect('/portal')
  const q = await searchParams

  const open = (await openAlerts(db, can.tripId)).find((a) => a.booking_id === bookingId) ?? null
  // The traveller is whoever the open report names, else whoever signed in on this phone (the lead on older sessions).
  const holder = can.pilgrims.find((p) => p.id === session.pilgrimId)?.id ?? can.pilgrims[0]?.id
  const who = open?.pilgrim_id ?? holder
  const [supervisor, card, city] = await Promise.all([supervisorFor(db, bookingId, who), guardCard(db, bookingId, who), cityToday(db, can.tripId, now)])
  const gates = GATES[city ?? 'makkah']
  const error = q.error ? t(`lost.errors.${ERRORS.find((e) => e === q.error) ?? 'invalid'}`) : null
  /** A gate in the pilgrim's language; in English and Urdu the Arabic name follows, as signs and guards use it. */
  const gateLabel = (key: string | null) => {
    if (!key) return ''
    if (!isGateKey(key)) return key
    const own = t(`lost.gates.${key}`)
    return locale === 'ar' ? own : `${own} · ${GATE_NAMES[key]}`
  }

  const mapUrl = open && open.lat != null && open.lng != null ? `https://maps.google.com/?q=${open.lat},${open.lng}` : null
  const waTo = supervisor ? waPhone(supervisor.phone) : null
  // To the supervisor, always in Arabic (src/lib/lost.ts).
  const waText = open ? supervisorText({ name: open.name, number: open.number, gate: open.gate_key }, mapUrl) : ''
  const tel = telOf(supervisor?.phone)
  const locate = { busy: t('lost.locate.busy'), ok: t('lost.locate.ok'), fail: t('lost.locate.fail') }

  return (
    <div className="home acc acc-portal lost-page">
      <div className="acc-head lost-head">
        <h1>{open ? t('lost.headOpen') : t('lost.headIdle')}</h1>
        <p>{open ? t('lost.leadOpen') : t('lost.leadIdle')}</p>
      </div>
      <main className="lost-main">
        {error && <p className="lost-error" role="alert">{error}</p>}

        {open ? (
          <>
            <section className="lost-sent" role="status">
              <b>{q.sent ? t('lost.sent') : t('lost.isOpen')}{supervisor ? t('lost.toSupervisor', { name: supervisor.name }) : ''}</b>
              <p>{q.gate ? t('lost.gateSaved', { gate: gateLabel(open.gate_key) }) : ''}{t('lost.soon')}</p>
            </section>

            <section className="lost-box" aria-labelledby="lost-gate-h">
              <h2 id="lost-gate-h">{t('lost.whereTitle')}</h2>
              <p className="lost-hint">{city === 'madinah' ? t('lost.pickGateMadinah') : city === 'makkah' ? t('lost.pickGateMakkah') : t('lost.pickGate')}</p>
              <div className="lost-gates">
                {gates.map((g) => (
                  <form key={g} method="post" action="/portal/do/lost-gate">
                    <input type="hidden" name="gate" value={g} />
                    <button type="submit" className={`lost-gate${open.gate_key === g ? ' on' : ''}`} aria-pressed={open.gate_key === g}>
                      {t(`lost.gates.${g}`)}{locale !== 'ar' && <small lang="ar" dir="rtl"> {GATE_NAMES[g]}</small>}
                    </button>
                  </form>
                ))}
              </div>
            </section>

            <section className="lost-box" aria-label={t('lost.contactLabel')}>
              {tel && <a className="lost-call" href={`tel:${tel}`}>{supervisor ? t('lost.callNamed', { name: supervisor.name }) : t('lost.call')}</a>}
              {waTo && <a className="lost-wa" href={`https://wa.me/${waTo}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">{t('lost.waSend')}</a>}
              {!mapUrl && <p className="lost-hint">{t('lost.noLocation')}</p>}
              <div className="lost-howto">
                <b>{t('lost.howtoTitle')}</b>
                <p>{t('lost.howto')}</p>
              </div>
              <form method="post" action="/portal/do/lost">
                {open.pilgrim_id && <input type="hidden" name="pilgrimId" value={open.pilgrim_id} />}
                <LostLocate words={locate} />
                <button type="submit" className="lost-again">{t('lost.again')}</button>
              </form>
            </section>

            <form method="post" action="/portal/do/lost-ok" className="lost-ok">
              <button type="submit">{t('lost.ok')}</button>
              <small>{t('lost.okHint')}</small>
            </form>
          </>
        ) : (
          <form method="post" action="/portal/do/lost" className="lost-report">
            {can.pilgrims.length <= 1 && holder && <input type="hidden" name="pilgrimId" value={holder} />}
            {can.pilgrims.length > 1 && (
              <fieldset className="lost-who">
                <legend>{t('lost.who')}</legend>
                {can.pilgrims.map((p) => (
                  <label key={p.id}><input type="radio" name="pilgrimId" value={p.id} defaultChecked={p.id === holder} /><span>{p.name}</span></label>
                ))}
              </fieldset>
            )}
            <LostLocate words={locate} />
            <button type="submit" className="lost-go">{t('lost.go')}</button>
            <p className="lost-hint">{t('lost.goHint')}</p>
            {tel && <a className="lost-call quiet" href={`tel:${tel}`}>{t('lost.callDirect')}</a>}
          </form>
        )}

        <GuardCard card={card} id="lost-guard" />

        <Link className="back wide" href="/portal">{t('lost.back')}</Link>
      </main>
    </div>
  )
}
