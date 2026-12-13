import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarLink } from '@/components/CalendarLink'
import { CompleteDetails } from '@/components/CompleteDetails'
import { Countdown } from '@/components/Countdown'
import { InviteCard } from '@/components/InviteCard'
import { PushOptIn } from '@/components/PushOptIn'
import { QuoteCard } from '@/components/QuoteCard'
import { TripDayCard } from '@/components/TripDayCard'
import { googleCalendarUrl } from '@/lib/calendar'
import { afterResponse, getDb } from '@/lib/env'
import { expireHolds } from '@/lib/expiry'
import { canReportLost, cityToday, openAlertId } from '@/lib/lost'
import { askForReview, getPortal, type Portal } from '@/lib/portal'
import { stageOf, visaChip, visaSteps, type Stage, type StageInput } from '@/lib/portalStage'
import { canLeaveQuote, quoteOf } from '@/lib/quotes'
import { ensureReferralCode, inviterSummary, referralSettings, referrerFor } from '@/lib/referrals'
import { getPilgrimSession } from '@/lib/session'
import { bookingContracts } from '@/lib/contracts'
import { tripDayView } from '@/lib/tripDay'
import { getSettings, qatarDate } from '@/lib/trips'
import { getWallet, meetingText } from '@/lib/wallet'
import { I18nProvider } from '@/i18n/client'
import { registerMessages } from '@/i18n/dict/slices'
import { getTr } from '@/i18n/server'
import type { TFunction } from '@/i18n/t'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('shell.titles.portal') }
}
export const dynamic = 'force-dynamic'

const QUOTE_NOTICES = ['saved', 'withdrawn', 'text', 'rating', 'not_allowed'] as const
type QuoteNotice = (typeof QUOTE_NOTICES)[number]
const isQuoteNotice = (v: string | undefined): v is QuoteNotice => (QUOTE_NOTICES as readonly string[]).includes(v ?? '')

type DocKind = StageInput['missing'][number]['kind']

/** The stage hero: the one card at the top of «حجزي», from stageOf(). */
function StageHero({ stage, calendar }: { stage: Stage; calendar?: { label: string; google: string | null } }) {
  const go = (l: { label: string; href: string }, cls: string) => l.href.startsWith('/') && !l.href.startsWith('//')
    ? <Link className={cls} href={l.href}>{l.label}</Link>
    : <a className={cls} href={l.href} {...(/^https?:/.test(l.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{l.label}</a>
  return (
    <section className={`p-next p-hero ${stage.kind} tone-${stage.tone}`} aria-labelledby="hero-h" aria-live="polite">
      <small>{stage.eyebrow}</small>
      <h2 id="hero-h">{stage.title}</h2>
      <p>{stage.subtitle}</p>
      {stage.countdownTo && <p className="p-hero-count"><Countdown at={stage.countdownTo} /></p>}
      {calendar && <CalendarLink label={calendar.label} google={calendar.google} />}
      {stage.facts.length > 0 && (
        <dl className="p-hero-facts">
          {stage.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd><bdi>{f.value}</bdi></dd></div>)}
        </dl>
      )}
      {stage.visas.length > 0 && (
        <ul className="p-chips">
          {stage.visas.map((v, i) => <li key={`${v.name}-${i}`} className={`p-chip ${v.tone}`}><span>{v.name}</span> <b>{v.label}</b></li>)}
        </ul>
      )}
      {stage.cta && go(stage.cta, 'btn')}
      {stage.secondary && go(stage.secondary, 'p-hero-more')}
    </section>
  )
}

/** One person's line in the status list: their documents and, when the campaign gets it, their visa timeline. */
function PersonRow({ p, you, t }: { p: Portal['pilgrims'][number]; you: boolean; t: TFunction }) {
  const docs = Object.values(p.documents)
  const done = docs.filter((d) => d && d.status !== 'unclear').length
  const redo = docs.some((d) => d?.status === 'unclear')
  const chip = p.visa === 'campaign' ? visaChip(p.name_ar, p.visa_status, t) : null
  return (
    <li className="p-person">
      <b className="p-person-name">{p.name_ar}{you && <small> · {t('portal.labels.you')}</small>}</b>
      <span className={`p-person-docs ${done === docs.length ? 'ok' : 'action'}`}>
        {t('portal.home.docs')}: {done === docs.length ? t('portal.home.docsDone') : t('portal.home.docsCount', { done, all: docs.length })}
        {redo && <> · {t('portal.home.docsRedo')}</>}
        {done < docs.length && <> <Link href="/portal/wallet#docs">{t('portal.home.docsGo')}</Link></>}
      </span>
      {chip ? (
        <span className="p-person-visa">
          {t('portal.home.visa')}: <b className={`p-chip ${chip.tone}`}>{chip.label}</b>
          <ol className="p-steps" aria-hidden="true">
            {visaSteps(p.visa_status, t).map((s) => <li key={s.label} className={s.state}>{s.label}</li>)}
          </ol>
        </span>
      ) : <span className="p-person-visa soft">{t('portal.home.visa')}: {p.visa === 'own' ? t('portal.home.ownVisa') : t('portal.home.noVisa')}</span>}
    </li>
  )
}

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ quote?: string; lost?: string }> }) {
  const db = await getDb()
  const tr = await getTr()
  const { t, fmt } = tr
  const now = new Date()
  const today = qatarDate(now)
  const session = await getPilgrimSession(db)
  if (!session) redirect('/login')
  const { bookingId } = session
  // Lapsed holds are expired for everyone after the response; this page treats its own lapsed hold as expired now.
  await afterResponse(expireHolds(db, now))
  const [portal, settings, wallet, dayView, lost, q] = await Promise.all([
    getPortal(db, bookingId), getSettings(db), getWallet(db, bookingId), tripDayView(db, bookingId, now), canReportLost(db, bookingId, now), searchParams,
  ])
  if (!portal) redirect('/login')

  const lapsed = portal.status === 'pending' && portal.paid === 0 && !!portal.hold_until && portal.hold_until < now.toISOString()
  const status = lapsed ? 'expired' : portal.status
  const live = status === 'pending' || status === 'review' || status === 'paid'
  const after = today > (portal.trip.return_date || portal.trip.depart_date)

  // The traveller holding the phone comes first everywhere; the lead for older sessions.
  const me = portal.pilgrims.find((p) => p.id === session.pilgrimId) ?? portal.pilgrims[0]
  const people = me ? [me, ...portal.pilgrims.filter((p) => p.id !== me.id)] : portal.pilgrims
  const showCalendar = live && portal.service !== 'visa_only' && today <= portal.trip.depart_date
  const mine = wallet.pilgrims.find((p) => p.id === me?.id) ?? wallet.pilgrims[0]

  const [city, lostOpen, quoteOpen, referrer, contracts] = await Promise.all([
    lost.ok ? cityToday(db, lost.tripId, now) : null,
    lost.ok ? openAlertId(db, bookingId).then(Boolean) : false,
    after ? canLeaveQuote(db, bookingId, now) : false,
    after && live ? referrerFor(db, bookingId, now) : null,
    live && !after ? bookingContracts(db, bookingId) : [],
  ])
  // A contract still waiting to be agreed to: the phone holder's own first.
  const waiting = contracts.filter((c) => !c.accepted_at)
  const nextContract = waiting.find((c) => c.pilgrim_id === me?.id) ?? waiting[0]
  const [savedQuote, invite, inviteSettings] = await Promise.all([
    quoteOpen ? quoteOf(db, bookingId) : null,
    referrer ? ensureReferralCode(db, referrer).then((code) => inviterSummary(db, code, now)) : null,
    referrer ? referralSettings(db) : null,
  ])

  // After the trip: one ask at a time — the pilgrim's own words first, then the map review, then the invitation.
  const quoteNotice = isQuoteNotice(q.quote) ? t(`portal.home.quoteNotice.${q.quote}`) : undefined
  const review = askForReview({ status, returnDate: portal.trip.return_date, today, reviewUrl: settings.review_url ?? '' })
  const ask = quoteOpen && (!savedQuote || quoteNotice || q.quote === 'view') ? 'quote'
    : review ? 'review'
    : invite && inviteSettings && invite.code.active ? 'invite' : null

  const missing: StageInput['missing'] = people.flatMap((p) => Object.entries(p.documents)
    .filter(([, doc]) => !doc || doc.status === 'unclear')
    .map(([kind, doc]) => ({ name: p.name_ar, kind: kind as DocKind, unclear: doc?.status === 'unclear' })))
  // Their own bus supervisor, else any on the booking who has one.
  const supBus = mine?.bus?.supervisor_phone ? mine.bus : wallet.pilgrims.map((p) => p.bus).find((b) => b?.supervisor_phone) ?? null
  const hotel = city === 'madinah' && mine?.madinah ? mine.madinah : mine?.makkah
  const stage = stageOf({
    status, service: portal.service, paid: portal.paid, remaining: portal.remaining, holdUntil: portal.hold_until,
    departDate: portal.trip.depart_date, returnDate: portal.trip.return_date, today, missing,
    visas: people.filter((p) => p.visa === 'campaign').map((p) => ({ name: p.name_ar, status: p.visa_status })),
    trip: {
      bus: mine?.bus?.no ?? null, time: mine?.bus?.depart_time ?? null, meeting: meetingText(settings.meeting_point, t('portal.labels.meetingDefault')), mapUrl: settings.map_url ?? null,
      supervisor: supBus ? { name: supBus.supervisor_name, phone: supBus.supervisor_phone } : null,
      city, hotel: hotel?.hotel ?? null, room: hotel?.room ?? null,
    },
    ask: ask === 'quote' ? { label: t('portal.home.ask.quote'), href: '#ask' }
      : ask === 'review' ? { label: t('portal.home.ask.review'), href: settings.review_url ?? '' }
      : ask === 'invite' ? { label: t('portal.home.ask.invite'), href: '#ask', title: t('portal.home.ask.inviteTitle'), text: t('portal.home.ask.inviteText', { off: fmt.number(inviteSettings!.off) }) }
      : null,
  }, tr)

  const stateLabel = t(status === 'pending' && portal.paid > 0 ? 'portal.home.state.deposit' : `portal.home.state.${status}`)
  const gappy = live ? portal.pilgrims.filter((p) => p.gaps.length).map(({ id, name_ar, gaps }) => ({ id, name_ar, gaps })) : []
  const firstName = me?.name_ar?.split(' ')[0]

  return (
    <div className="home acc acc-portal">
      <div className="acc-head p-band">
        <p className="p-band-top"><span>{t('portal.home.booking')} <b dir="ltr">{portal.number}</b></span><span className={`tag ${status}`}>{stateLabel}</span></p>
        <h1>{firstName ? t('portal.home.hello', { name: firstName }) : t('shell.titles.portal')}</h1>
        <p><bdi>{portal.trip.name}</bdi> · <bdi>{fmt.range(portal.trip.depart_date, portal.trip.return_date)}</bdi></p>
      </div>
      <main className="reg done step portal">
        {q.lost === 'closed' && <p className="p-lost-closed" role="status">{t('portal.home.lostClosed')}</p>}
        {lostOpen && <Link className="p-lost" href="/portal/lost"><b>{t('portal.home.lostOpen')}</b><small>{t('portal.home.lostOpenGo')}</small></Link>}

        <StageHero stage={stage} calendar={showCalendar ? { label: t('portal.calendar.add'), google: await googleCalendarUrl(db, bookingId, tr.locale) } : undefined} />

        {nextContract && (
          <div className="paper-prompt" role="status">
            <p>{t('portal.contract.prompt')}</p>
            <div><Link className="btn" href={`/portal/contract/${nextContract.pilgrim_id}`}>{t('portal.contract.open')}</Link></div>
          </div>
        )}

        {live && !after && <TripDayCard view={dayView} compact />}

        {gappy.length > 0 && (
          <section className="p-complete" id="complete" aria-labelledby="complete-h">
            <small>{t('portal.home.complete.eyebrow')}</small>
            <h2 id="complete-h">{t('portal.home.complete.title')}</h2>
            <p>{t('portal.home.complete.text')}</p>
            {/* CompleteDetails reuses the register form's PassportScan and DateField: they read site.register. */}
            <I18nProvider locale={tr.locale} messages={registerMessages(tr.locale)}>
              {gappy.map((p) => <CompleteDetails key={p.id} pilgrim={p} today={today} departYear={Number(portal.trip.depart_date.slice(0, 4))} />)}
            </I18nProvider>
          </section>
        )}

        {ask === 'quote' && <div id="ask"><QuoteCard notice={quoteNotice} saved={savedQuote ? { rating: savedQuote.rating, text: savedQuote.text, consent: !!savedQuote.consent, status: savedQuote.status } : null} /></div>}
        {ask === 'invite' && invite && inviteSettings && <div id="ask"><InviteCard summary={invite} settings={inviteSettings} site="https://sirajumrah.com" /></div>}
        {/* A saved opinion stays one tap away, to edit it or withdraw consent to publish. */}
        {savedQuote && ask !== 'quote' && <Link className="p-hero-more" href="/portal?quote=view#quote">{t('portal.home.ask.mine')}</Link>}
        {ask === 'review' && settings.whatsapp_channel && <a className="p-channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer">{t('portal.home.channel')}</a>}

        <section className="p-sum p-status" aria-labelledby="status-h">
          <h2 id="status-h" className="sr-only">{t('portal.home.status')}</h2>
          <p><b><bdi>{portal.trip.name}</bdi></b> · <bdi>{fmt.range(portal.trip.depart_date, portal.trip.return_date)}</bdi></p>
          <p className="soft">{t(`portal.labels.service.${portal.service}`)}{portal.service !== 'visa_only' ? ` · ${portal.room_type ? t(`portal.labels.room.${portal.room_type}`) : t('portal.labels.roomByOffice')}` : ''}</p>
          <dl aria-label={t('portal.home.money')}>
            <div><dt>{t('portal.home.total')}</dt><dd>{portal.amount != null ? fmt.money(portal.amount) : '—'}</dd></div>
            <div><dt>{t('portal.home.paid')}</dt><dd>{fmt.money(portal.paid)}</dd></div>
            <div><dt>{t('portal.home.left')}</dt><dd className={portal.remaining ? 'due' : undefined}>{portal.remaining != null ? fmt.money(portal.remaining) : '—'}</dd></div>
          </dl>
          {live && !!portal.remaining && stage.kind !== 'pay' && stage.kind !== 'review' && <Link className="p-hero-more" href="/pay">{t('portal.home.pay')}</Link>}
          {portal.paid > 0 && <Link className="p-hero-more" href="/portal/papers/statement">{t('portal.home.statement')}</Link>}
        </section>

        {live && (
          <section className="p-sum p-people" aria-labelledby="people-h">
            <h2 id="people-h">{t('portal.home.people', { count: people.length })}</h2>
            <ul>{people.map((p) => <PersonRow key={p.id} p={p} you={p.id === me?.id && people.length > 1} t={t} />)}</ul>
          </section>
        )}

        {live && !after && <PushOptIn />}
      </main>
    </div>
  )
}
