import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CompleteDetails } from '@/components/CompleteDetails'
import { Countdown } from '@/components/Countdown'
import { InviteCard } from '@/components/InviteCard'
import { PushOptIn } from '@/components/PushOptIn'
import { QuoteCard } from '@/components/QuoteCard'
import { TripDayCard } from '@/components/TripDayCard'
import { roomLabel, serviceLabel } from '@/lib/admin'
import { afterResponse, getDb } from '@/lib/env'
import { expireHolds } from '@/lib/expiry'
import { dateRange, money } from '@/lib/format'
import { canReportLost, cityToday, openAlertId } from '@/lib/lost'
import { askForReview, getPortal, type Portal } from '@/lib/portal'
import { stageOf, visaChip, visaSteps, type Stage, type StageInput } from '@/lib/portalStage'
import { canLeaveQuote, quoteOf } from '@/lib/quotes'
import { ensureReferralCode, inviterSummary, referralSettings, referrerFor } from '@/lib/referrals'
import { getPilgrimSession } from '@/lib/session'
import { tripDayView } from '@/lib/tripDay'
import { getSettings, qatarDate } from '@/lib/trips'
import { getWallet, meetingText } from '@/lib/wallet'

export const metadata = { title: 'حجزي' }
export const dynamic = 'force-dynamic'

/** Every word of the home in one place (Phase 2 adds English and Urdu). */
const WORDS = {
  hello: (name: string) => `أهلًا ${name}`, booking: 'حجز رقم',
  state: { pending: 'بانتظار الدفع', deposit: 'دُفع عربون', review: 'الإيصال قيد المراجعة', paid: 'مؤكَّد ومدفوع', expired: 'انتهت المهلة', cancelled: 'ملغي' },
  lostClosed: 'الحمد لله على سلامتك. أُغلق البلاغ وأُبلغ المشرف.',
  lostOpen: 'بلاغ «تُهت» مفتوح', lostOpenGo: 'افتح صفحة المساعدة',
  complete: { eyebrow: 'خطوة مهمة', title: 'أكمل بيانات جوازك', text: 'صوّر صفحة الجواز وتتعبّأ البيانات وحدها، ثم احفظ. نحتاجها لاستخراج التأشيرة وكشوف السفر.' },
  status: 'حالة الحجز', money: 'الدفع', total: 'الإجمالي', paid: 'المدفوع', left: 'المتبقي', pay: 'ادفع', statement: 'كشف الحساب',
  people: (n: number) => (n > 1 ? `المسافرون في الحجز (${n})` : 'المسافر'), you: 'أنت',
  docs: 'المستندات', docsDone: 'كاملة ✓', docsCount: (done: number, all: number) => `${done} من ${all}`, docsRedo: 'صورة تحتاج إعادة', docsGo: 'ارفع',
  visa: 'التأشيرة', ownVisa: 'تأشيرته الخاصة', noVisa: 'لا تحتاج تأشيرة',
  ask: { quote: 'اكتب رأيك', review: 'اكتب رأيك على خرائط جوجل', invite: 'أرسل الدعوة', mine: 'رأيك المحفوظ: عدّله أو اسحب موافقة النشر', inviteTitle: 'شارك الأجر مع من تحب', inviteText: (off: number) => `لقريبك خصم ${off} ر.ق على أول عمرة معنا، ولك رصيد في رحلتك القادمة حين يسافر.` },
  channel: 'تابع قناتنا لمواعيد الرحلات القادمة',
}
const QUOTE_NOTICE: Record<string, string> = { saved: 'حُفظ رأيك.', withdrawn: 'سحبنا موافقتك: لن يُنشر كلامك بعد الآن.', text: 'اكتب رأيك في 280 حرفًا أو أقل.', rating: 'اختر تقييمك بالنجوم.', not_allowed: 'يُكتب الرأي بعد انتهاء الرحلة.' }

type DocKind = StageInput['missing'][number]['kind']

/** The stage hero: the one card at the top of «حجزي», from stageOf(). */
function StageHero({ stage }: { stage: Stage }) {
  const go = (l: { label: string; href: string }, cls: string) => l.href.startsWith('/') && !l.href.startsWith('//')
    ? <Link className={cls} href={l.href}>{l.label}</Link>
    : <a className={cls} href={l.href} {...(/^https?:/.test(l.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{l.label}</a>
  return (
    <section className={`p-next p-hero ${stage.kind} tone-${stage.tone}`} aria-labelledby="hero-h" aria-live="polite">
      <small>{stage.eyebrow}</small>
      <h2 id="hero-h">{stage.title}</h2>
      <p>{stage.subtitle}</p>
      {stage.countdownTo && <p className="p-hero-count"><Countdown at={stage.countdownTo} /></p>}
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
function PersonRow({ p, you }: { p: Portal['pilgrims'][number]; you: boolean }) {
  const docs = Object.values(p.documents)
  const done = docs.filter((d) => d && d.status !== 'unclear').length
  const redo = docs.some((d) => d?.status === 'unclear')
  const chip = p.visa === 'campaign' ? visaChip(p.name_ar, p.visa_status) : null
  return (
    <li className="p-person">
      <b className="p-person-name">{p.name_ar}{you && <small> · {WORDS.you}</small>}</b>
      <span className={`p-person-docs ${done === docs.length ? 'ok' : 'action'}`}>
        {WORDS.docs}: {done === docs.length ? WORDS.docsDone : WORDS.docsCount(done, docs.length)}
        {redo && <> · {WORDS.docsRedo}</>}
        {done < docs.length && <> <Link href="/portal/wallet#docs">{WORDS.docsGo}</Link></>}
      </span>
      {chip ? (
        <span className="p-person-visa">
          {WORDS.visa}: <b className={`p-chip ${chip.tone}`}>{chip.label}</b>
          <ol className="p-steps" aria-hidden="true">
            {visaSteps(p.visa_status).map((s) => <li key={s.label} className={s.state}>{s.label}</li>)}
          </ol>
        </span>
      ) : <span className="p-person-visa soft">{WORDS.visa}: {p.visa === 'own' ? WORDS.ownVisa : WORDS.noVisa}</span>}
    </li>
  )
}

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ quote?: string; lost?: string }> }) {
  const db = await getDb()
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
  const mine = wallet.pilgrims.find((p) => p.id === me?.id) ?? wallet.pilgrims[0]

  const [city, lostOpen, quoteOpen, referrer] = await Promise.all([
    lost.ok ? cityToday(db, lost.tripId, now) : null,
    lost.ok ? openAlertId(db, bookingId).then(Boolean) : false,
    after ? canLeaveQuote(db, bookingId, now) : false,
    after && live ? referrerFor(db, bookingId, now) : null,
  ])
  const [savedQuote, invite, inviteSettings] = await Promise.all([
    quoteOpen ? quoteOf(db, bookingId) : null,
    referrer ? ensureReferralCode(db, referrer).then((code) => inviterSummary(db, code, now)) : null,
    referrer ? referralSettings(db) : null,
  ])

  // After the trip: one ask at a time — the pilgrim's own words first, then the map review, then the invitation.
  const quoteNotice = QUOTE_NOTICE[q.quote ?? '']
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
      bus: mine?.bus?.no ?? null, time: mine?.bus?.depart_time ?? null, meeting: meetingText(settings.meeting_point), mapUrl: settings.map_url ?? null,
      supervisor: supBus ? { name: supBus.supervisor_name, phone: supBus.supervisor_phone } : null,
      city, hotel: hotel?.hotel ?? null, room: hotel?.room ?? null,
    },
    ask: ask === 'quote' ? { label: WORDS.ask.quote, href: '#ask' }
      : ask === 'review' ? { label: WORDS.ask.review, href: settings.review_url ?? '' }
      : ask === 'invite' ? { label: WORDS.ask.invite, href: '#ask', title: WORDS.ask.inviteTitle, text: WORDS.ask.inviteText(inviteSettings!.off) }
      : null,
  })

  const stateLabel = status === 'pending' && portal.paid > 0 ? WORDS.state.deposit : WORDS.state[status]
  const gappy = live ? portal.pilgrims.filter((p) => p.gaps.length).map(({ id, name_ar, gaps }) => ({ id, name_ar, gaps })) : []
  const firstName = me?.name_ar?.split(' ')[0]

  return (
    <div className="home acc acc-portal">
      <div className="acc-head p-band">
        <p className="p-band-top"><span>{WORDS.booking} <b dir="ltr">{portal.number}</b></span><span className={`tag ${status}`}>{stateLabel}</span></p>
        <h1>{firstName ? WORDS.hello(firstName) : 'حجزي'}</h1>
        <p>{portal.trip.name} · {dateRange(portal.trip.depart_date, portal.trip.return_date)}</p>
      </div>
      <main className="reg done step portal">
        {q.lost === 'closed' && <p className="p-lost-closed" role="status">{WORDS.lostClosed}</p>}
        {lostOpen && <Link className="p-lost" href="/portal/lost"><b>{WORDS.lostOpen}</b><small>{WORDS.lostOpenGo}</small></Link>}

        <StageHero stage={stage} />

        {live && !after && <TripDayCard view={dayView} compact />}

        {gappy.length > 0 && (
          <section className="p-complete" id="complete" aria-labelledby="complete-h">
            <small>{WORDS.complete.eyebrow}</small>
            <h2 id="complete-h">{WORDS.complete.title}</h2>
            <p>{WORDS.complete.text}</p>
            {gappy.map((p) => <CompleteDetails key={p.id} pilgrim={p} today={today} departYear={Number(portal.trip.depart_date.slice(0, 4))} />)}
          </section>
        )}

        {ask === 'quote' && <div id="ask"><QuoteCard notice={quoteNotice} saved={savedQuote ? { rating: savedQuote.rating, text: savedQuote.text, consent: !!savedQuote.consent, status: savedQuote.status } : null} /></div>}
        {ask === 'invite' && invite && inviteSettings && <div id="ask"><InviteCard summary={invite} settings={inviteSettings} site="https://sirajumrah.com" /></div>}
        {/* A saved opinion stays one tap away, to edit it or withdraw consent to publish. */}
        {savedQuote && ask !== 'quote' && <Link className="p-hero-more" href="/portal?quote=view#quote">{WORDS.ask.mine}</Link>}
        {ask === 'review' && settings.whatsapp_channel && <a className="p-channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer">{WORDS.channel}</a>}

        <section className="p-sum p-status" aria-labelledby="status-h">
          <h2 id="status-h" className="sr-only">{WORDS.status}</h2>
          <p><b>{portal.trip.name}</b> · {dateRange(portal.trip.depart_date, portal.trip.return_date)}</p>
          <p className="soft">{serviceLabel(portal.service)}{portal.service !== 'visa_only' ? ` · ${portal.room_type ? roomLabel(portal.room_type) : 'الغرفة يحددها المكتب'}` : ''}</p>
          <dl aria-label={WORDS.money}>
            <div><dt>{WORDS.total}</dt><dd>{portal.amount != null ? money(portal.amount) : '—'}</dd></div>
            <div><dt>{WORDS.paid}</dt><dd>{money(portal.paid)}</dd></div>
            <div><dt>{WORDS.left}</dt><dd className={portal.remaining ? 'due' : undefined}>{portal.remaining != null ? money(portal.remaining) : '—'}</dd></div>
          </dl>
          {live && !!portal.remaining && stage.kind !== 'pay' && stage.kind !== 'review' && <Link className="p-hero-more" href="/pay">{WORDS.pay}</Link>}
          {portal.paid > 0 && <Link className="p-hero-more" href="/portal/papers/statement">{WORDS.statement}</Link>}
        </section>

        {live && (
          <section className="p-sum p-people" aria-labelledby="people-h">
            <h2 id="people-h">{WORDS.people(people.length)}</h2>
            <ul>{people.map((p) => <PersonRow key={p.id} p={p} you={p.id === me?.id && people.length > 1} />)}</ul>
          </section>
        )}

        {live && !after && <PushOptIn />}
      </main>
    </div>
  )
}
