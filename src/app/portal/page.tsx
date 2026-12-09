import Link from 'next/link'
import { CompleteDetails } from '@/components/CompleteDetails'
import { redirect } from 'next/navigation'
import { PortalWallet } from '@/components/PortalWallet'
import { PushOptIn } from '@/components/PushOptIn'
import { PortalLogout } from '@/components/WalletClient'
import { DocumentUploads } from '@/components/register/DocumentUploads'
import { SiteFooter } from '@/components/SiteFooter'
import { roomLabel, serviceLabel } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, money } from '@/lib/format'
import { expireHolds } from '@/lib/expiry'
import { askForReview, getPortal, nextStep, type NextStepInput } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings, qatarDate } from '@/lib/trips'
import { getWallet } from '@/lib/wallet'
import { tripPhase } from '@/lib/companion'
import { tripDayView } from '@/lib/tripDay'
import { TripDayCard } from '@/components/TripDayCard'
import { ORIGINAL_NAMES } from '@/lib/papers'
import { InviteCard } from '@/components/InviteCard'
import { QuoteCard } from '@/components/QuoteCard'
import { canLeaveQuote, quoteOf } from '@/lib/quotes'
import { ensureReferralCode, inviterSummary, referralSettings, referrerFor } from '@/lib/referrals'
import { canReportLost, openAlerts } from '@/lib/lost'

export const metadata = { title: 'حجزي' }
export const dynamic = 'force-dynamic'

const STATE: Record<string, { label: string; text: string }> = {
  pending: { label: 'بانتظار الدفع', text: 'حجزك مسجّل. أكمل الدفع ليتأكد مقعدك.' },
  review: { label: 'الإيصال قيد المراجعة', text: 'استلمنا إيصالك ونراجعه.' },
  paid: { label: 'مؤكَّد ومدفوع', text: 'حجزك مؤكَّد. نراك في الرحلة بإذن الله.' },
  expired: { label: 'انتهت المهلة', text: 'انتهت مهلة الدفع. اتصل بنا إن أردت إعادة الحجز.' },
  cancelled: { label: 'ملغي', text: 'هذا الحجز ملغي. اتصل بنا للاستفسار.' },
}

const QUOTE_NOTICE: Record<string, string> = { saved: 'حُفظ رأيك.', withdrawn: 'سحبنا موافقتك: لن يُنشر كلامك بعد الآن.', text: 'اكتب رأيك في 280 حرفًا أو أقل.', rating: 'اختر تقييمك بالنجوم.', not_allowed: 'يُكتب الرأي بعد انتهاء الرحلة.' }

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ quote?: string; lost?: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  await expireHolds(db, new Date())
  const [portal, settings] = await Promise.all([bookingId ? getPortal(db, bookingId) : null, getSettings(db)])
  if (!portal) redirect('/login')
  const live = portal.status === 'pending' || portal.status === 'review' || portal.status === 'paid'
  const wallet = live ? await getWallet(db, portal.id) : null
  const state = portal.status === 'pending' && portal.paid > 0 ? { label: 'دُفع عربون', text: 'مقعدك ثابت. أكمل المتبقي قبل السفر.' } : STATE[portal.status]
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  const initial: Record<string, 'done'> = {}
  const notes: Record<string, string> = {}
  for (const p of portal.pilgrims) for (const [kind, doc] of Object.entries(p.documents)) {
    if (doc && doc.status !== 'unclear') initial[`${p.id}.${kind}`] = 'done'
    if (doc?.status === 'unclear') notes[`${p.id}.${kind}`] = doc.note ?? 'الصورة غير واضحة'
  }

  const missing: NextStepInput['missing'] = portal.pilgrims.flatMap((p) => Object.entries(p.documents)
    .filter(([, doc]) => !doc || doc.status === 'unclear')
    .map(([kind, doc]) => ({ name: p.name_ar, kind: kind as NextStepInput['missing'][number]['kind'], unclear: doc?.status === 'unclear' })))
  const step = nextStep({ ...portal, depart_date: portal.trip.depart_date, missing })
  const docsDone = live && missing.length === 0
  const gappy = portal.pilgrims.filter((p) => p.gaps.length).map(({ id, name_ar, gaps }) => ({ id, name_ar, gaps }))
  const refunds = await db.all<{ id: string; amount: number; created_at: string }>('SELECT id, amount, created_at FROM refunds WHERE booking_id = ? ORDER BY created_at', portal.id)
  const held = await db.all<{ kind: keyof typeof ORIGINAL_NAMES; name_ar: string }>(
    'SELECT o.kind, p.name_ar FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ? AND o.returned_at IS NULL ORDER BY p.is_lead DESC, o.received_at', portal.id)
  const hasOriginals = held.length > 0 || !!(await db.first('SELECT 1 AS one FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ?', portal.id))
  const review = askForReview({ status: portal.status, returnDate: portal.trip.return_date, today: qatarDate(new Date()), reviewUrl: settings.review_url ?? '' })
  const dayView = await tripDayView(db, portal.id, new Date())
  const phase = tripPhase(portal.trip.depart_date, portal.trip.return_date ?? '', qatarDate(new Date()))
  const referrer = await referrerFor(db, portal.id, new Date())
  const invite = referrer ? await inviterSummary(db, await ensureReferralCode(db, referrer), new Date()) : null
  const inviteSettings = invite ? await referralSettings(db) : null
  const quoteOpen = await canLeaveQuote(db, portal.id, new Date())
  const savedQuote = quoteOpen ? await quoteOf(db, portal.id) : null
  const q = await searchParams
  const quoteNotice = QUOTE_NOTICE[q.quote ?? '']
  // «تُهت؟» is offered only while the trip is on; an open report gets a gentle way back to its page.
  const lost = live ? await canReportLost(db, portal.id, new Date()) : null
  const lostOpen = lost?.ok ? (await openAlerts(db, lost.tripId)).some((a) => a.booking_id === portal.id) : false
  const holdText = portal.hold_until && portal.paid === 0 ? `مقعدك محجوز مؤقتًا حتى ${new Date(portal.hold_until).toLocaleString('ar-QA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })}.` : ''

  return (
    <div className="home acc acc-portal">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/guide">الدليل</Link>
      </header>
      <div className="acc-head p-band">
        <p className="p-band-top"><span>حجز رقم <b dir="ltr">{portal.number}</b></span><span className={`tag ${portal.status}`}>{state.label}</span></p>
        <h1>{portal.pilgrims[0]?.name_ar ? `أهلًا ${portal.pilgrims[0].name_ar.split(' ')[0]}` : 'حجزي'}</h1>
        <p>{portal.trip.name} · {dateRange(portal.trip.depart_date, portal.trip.return_date)}</p>
      </div>
      <main className="reg done step portal">

        {q.lost === 'closed' && <p className="p-lost-closed" role="status">الحمد لله على سلامتك. أُغلق البلاغ وأُبلغ المشرف.</p>}
        {lost?.ok && (
          <Link className="p-lost" href="/portal/lost">
            <b>تُهت؟ اضغط هنا</b>
            <small>{lostOpen ? 'بلاغك مفتوح — افتح صفحة المساعدة' : 'نبلغ مشرف حافلتك بمكانك فورًا'}</small>
          </Link>
        )}

        {live && gappy.length > 0 && (
          <section className="p-complete" id="complete">
            <small>خطوة مهمة</small>
            <h2>أكمل بيانات جوازك</h2>
            <p>صوّر صفحة الجواز وتتعبّأ البيانات وحدها، ثم احفظ. نحتاجها لاستخراج التأشيرة وكشوف السفر.</p>
            {gappy.map((p) => <CompleteDetails key={p.id} pilgrim={p} today={qatarDate(new Date())} departYear={Number(portal.trip.depart_date.slice(0, 4))} />)}
          </section>
        )}

        {review && step?.kind !== 'pay' ? (
          <section className="p-next review">
            <small>{portal.service === 'visa_only' ? 'تقبّل الله منك' : 'حمدًا لله على السلامة'}</small>
            <h1>شاركنا رأيك في رحلتك</h1>
            <p>رأيك يهمنا، ويعيننا على خدمتك على نحو أفضل، ويعين غيرك على الاختيار عن معرفة.</p>
            <a className="btn" href={settings.review_url} target="_blank" rel="noopener noreferrer">اكتب رأيك على خرائط جوجل</a>
            {settings.whatsapp_channel && <a className="p-channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer">تابع قناتنا لمواعيد الرحلات القادمة</a>}
          </section>
        ) : step ? (
          <section className={`p-next ${step.kind}`} aria-live="polite">
            <small>{step.kind === 'ready' ? 'حجزك جاهز' : 'خطوتك التالية'}</small>
            <h1>{step.title}</h1>
            <p>{step.kind === 'pay' ? (portal.paid > 0 ? 'مقعدك ثابت بالعربون. أكمل الباقي قبل السفر.' : holdText || 'ادفع عربونًا أو المبلغ كله ليثبت مقعدك.')
              : step.kind === 'wait' ? 'استلمنا إيصالك، ونبلغك حين يتأكد.'
              : step.kind === 'docs' ? 'صوّرها بجوالك وارفعها من الأسفل.'
              : portal.service === 'visa_only' ? 'نبلغك على واتساب حين تصدر التأشيرة.' : `نراك ${dayLabel(portal.trip.depart_date)} في مقر الحملة بإذن الله.`}</p>
            {step.kind === 'pay' && <Link className="btn" href="/pay">طريقة الدفع</Link>}
            {step.kind === 'docs' && <a className="btn" href="#docs">ارفع الآن</a>}
          </section>
        ) : <p className="p-closed">{state.text}</p>}

        {quoteOpen && <QuoteCard notice={quoteNotice} saved={savedQuote ? { rating: savedQuote.rating, text: savedQuote.text, consent: !!savedQuote.consent, status: savedQuote.status } : null} />}

        {invite && inviteSettings && invite.code.active ? <InviteCard summary={invite} settings={inviteSettings} site="https://sirajumrah.com" /> : null}

        {live && dayView.mode !== 'none' && dayView.mode !== 'after' && <TripDayCard view={dayView} meeting={settings.meeting_point} mapUrl={settings.map_url} />}

        {live && dayView.mode === 'none' && phase.phase !== 'after' && (
          <section className={`p-guide ${phase.phase}`}>
            <small>{phase.phase === 'during' ? 'أنت في رحلة العمرة' : phase.days === 1 ? 'الرحلة غدًا' : `باقي ${phase.days} أيام على الرحلة`}</small>
            <h2>{phase.phase === 'during' ? 'رفيق العمرة معك خطوة بخطوة' : 'جهّز حقيبتك وراجع خطوات العمرة'}</h2>
            <p>{phase.phase === 'during'
              ? 'يعدّ أشواط الطواف والسعي، ويذكّرك بالذكر في موضعه، ويكمل معك لو أغلقت الجوال.'
              : 'في الدليل قائمة تجهيز تحفظ ما جهّزته، والأذكار الواردة بخط كبير، وأهم التطبيقات.'}</p>
            <Link className="p-guide-go" href={phase.phase === 'during' ? '/guide/umrah' : '/guide'}>{phase.phase === 'during' ? 'افتح رفيق العمرة' : 'افتح دليل المعتمر'}</Link>
          </section>
        )}
        {live && <PushOptIn />}

        <div className="p-sum">
          <p><b>{portal.trip.name}</b> · {dateRange(portal.trip.depart_date, portal.trip.return_date)}</p>
          <p className="soft">{serviceLabel(portal.service)}{portal.service !== 'visa_only' ? ` · ${portal.room_type ? roomLabel(portal.room_type) : 'الغرفة يحددها المكتب'}` : ''} · {portal.pilgrims.length > 1 ? `${portal.pilgrims.length} أفراد` : 'فرد واحد'}</p>
          <dl>
            <div><dt>الإجمالي</dt><dd>{portal.amount != null ? money(portal.amount) : '—'}</dd></div>
            <div><dt>المدفوع</dt><dd>{money(portal.paid)}</dd></div>
            <div><dt>المتبقي</dt><dd className={portal.remaining ? 'due' : undefined}>{portal.remaining != null ? money(portal.remaining) : '—'}</dd></div>
          </dl>
        </div>

        {wallet && <PortalWallet wallet={wallet} bookingId={portal.id} number={portal.number} service={portal.service} trip={portal.trip} settings={settings} />}

        {(live || portal.paid > 0 || refunds.length > 0 || hasOriginals) && (
          <section className="p-papers" id="papers">
            <h2>أوراقي <small>اطبعها أو احفظها PDF</small></h2>
            <div className="paper-links">
              {live && <Link className="back" href="/portal/papers/confirmation">تأكيد الحجز</Link>}
              {(portal.paid > 0 || refunds.length > 0) && <Link className="back" href="/portal/papers/statement">كشف الحساب</Link>}
              {refunds.map((r) => <Link key={r.id} className="back" href={`/portal/refunds/${r.id}`}>إيصال استرداد {money(r.amount)}</Link>)}
              {hasOriginals && <Link className="back" href="/portal/papers/originals">إيصال المستندات الأصلية</Link>}
            </div>
            {held.length > 0 && <p className="reg-hint">عند المكتب الآن: {held.map((h) => `${ORIGINAL_NAMES[h.kind]} ${h.name_ar}`).join('، ')}.</p>}
            {wallet && portal.paid > 0 && <p className="reg-hint">إيصالات الدفعات في «محفظتي» أعلاه، وفي كشف الحساب.</p>}
          </section>
        )}

        {live && (
          <details className="p-docs" id="docs" open={!docsDone}>
            <summary>{docsDone ? <>المستندات كاملة <span aria-hidden="true">✓</span></> : 'المستندات المطلوبة'}<small>{docsDone ? 'عرض أو تغيير' : `${missing.length} ${missing.length === 1 ? 'صورة' : 'صور'} باقية`}</small></summary>
            <DocumentUploads bookingId={portal.id} pilgrims={portal.pilgrims.map(({ id, name_ar, resident, ownVisa }) => ({ id, name_ar, resident, ownVisa }))} initial={initial} notes={notes} />
          </details>
        )}

        <a className="back wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(`السلام عليكم، أستفسر عن الحجز رقم ${portal.number}`)}`}>اسأل المكتب على واتساب</a>
        <PortalLogout />
      </main>
      <SiteFooter settings={settings} />
    </div>
  )
}
