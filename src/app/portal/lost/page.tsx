import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LostLocate } from '@/components/LostLocate'
import { PrintButton } from '@/components/PrintButton'
import { waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { GATES, canReportLost, cityToday, guardCard, openAlerts, supervisorFor } from '@/lib/lost'
import { getPilgrimBooking } from '@/lib/session'

export const metadata = { title: 'تُهت؟' }
export const dynamic = 'force-dynamic'

const ERRORS: Record<string, string> = {
  limit: 'أرسلت بلاغات كثيرة في وقت قصير. اتصل بالمشرف مباشرة من الزر أدناه.',
  invalid: 'تعذّر إرسال البلاغ. حاول مرة أخرى، أو اتصل بالمشرف مباشرة.',
  not_during: 'البلاغ متاح أيام الرحلة فقط.',
  gate: 'تعذّر حفظ الباب. اختر بابًا من القائمة.',
}

const telOf = (n?: string | null) => (n ? n.replace(/[^\d+]/g, '') : '')

/** «تُهت؟»: one big button that tells the bus supervisor, then the ways to be found, and a card to show a guard. */
export default async function LostPage({ searchParams }: { searchParams: Promise<{ sent?: string; gate?: string; error?: string }> }) {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) redirect('/login')
  const now = new Date()
  const can = await canReportLost(db, bookingId, now)
  if (!can.ok) redirect('/portal')
  const q = await searchParams

  const open = (await openAlerts(db, can.tripId)).find((a) => a.booking_id === bookingId) ?? null
  const who = open?.pilgrim_id ?? undefined
  const [supervisor, card, city] = await Promise.all([supervisorFor(db, bookingId, who), guardCard(db, bookingId, who), cityToday(db, can.tripId, now)])
  const gates = GATES[city ?? 'makkah']
  const error = q.error ? ERRORS[q.error] ?? ERRORS.invalid : null

  const mapUrl = open && open.lat != null && open.lng != null ? `https://maps.google.com/?q=${open.lat},${open.lng}` : null
  const waTo = supervisor ? waPhone(supervisor.phone) : null
  const waText = open ? [
    `السلام عليكم، أنا ${open.name}${open.number ? ` (حجز ${open.number})` : ''}، تُهت عن المجموعة وأحتاج مساعدتك.`,
    open.gate ? `أنا عند ${open.gate}.` : '',
    mapUrl ? `موقعي: ${mapUrl}` : '',
  ].filter(Boolean).join('\n') : ''
  const tel = telOf(supervisor?.phone)

  return (
    <div className="home acc acc-portal lost-page">
      <header className="h-top">
        <Link href="/portal" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/portal">حجزي</Link>
      </header>
      <div className="acc-head lost-head">
        <h1>{open ? 'المشرف يعلم بمكانك' : 'لا تقلق، نحن معك'}</h1>
        <p>{open ? 'ابقَ حيث أنت إن استطعت، واختر أقرب باب إليك ليسهل الوصول إليك.' : 'اضغط الزر الأحمر ليصل بلاغك إلى مشرف حافلتك فورًا، ثم ابقَ في مكانك.'}</p>
      </div>
      <main className="lost-main">
        {error && <p className="lost-error" role="alert">{error}</p>}

        {open ? (
          <>
            <section className="lost-sent" role="status">
              <b>{q.sent ? 'أُرسل بلاغك' : 'بلاغك مفتوح'}{supervisor ? ` إلى المشرف ${supervisor.name}` : ''}</b>
              <p>{q.gate ? `حُفظ الباب: ${open.gate ?? ''}. ` : ''}سيتواصل معك قريبًا بإذن الله. أبقِ جوالك قريبًا وصوته مرتفعًا.</p>
            </section>

            <section className="lost-box" aria-labelledby="lost-gate-h">
              <h2 id="lost-gate-h">أين أنت الآن؟</h2>
              <p className="lost-hint">اختر أقرب باب تراه أمامك{city === 'madinah' ? ' في المسجد النبوي' : city === 'makkah' ? ' في المسجد الحرام' : ''}.</p>
              <div className="lost-gates">
                {gates.map((g) => (
                  <form key={g} method="post" action="/portal/do/lost-gate">
                    <input type="hidden" name="gate" value={g} />
                    <button type="submit" className={`lost-gate${open.gate === g ? ' on' : ''}`} aria-pressed={open.gate === g}>{g}</button>
                  </form>
                ))}
              </div>
            </section>

            <section className="lost-box" aria-label="تواصل مع المشرف">
              {tel && <a className="lost-call" href={`tel:${tel}`}>اتصل بالمشرف{supervisor ? ` ${supervisor.name}` : ''}</a>}
              {waTo && <a className="lost-wa" href={`https://wa.me/${waTo}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">أرسل موقعي للمشرف في واتساب</a>}
              {!mapUrl && <p className="lost-hint">لم نتمكن من تحديد موقعك تلقائيًا. شارك موقعك من واتساب كما في الخطوات أدناه.</p>}
              <div className="lost-howto">
                <b>لمشاركة موقعك المباشر:</b>
                <p>افتح محادثة المشرف ← 📎 ← الموقع ← مشاركة الموقع المباشر</p>
              </div>
              <form method="post" action="/portal/do/lost">
                {open.pilgrim_id && <input type="hidden" name="pilgrimId" value={open.pilgrim_id} />}
                <LostLocate />
                <button type="submit" className="lost-again">أعد إرسال موقعي الحالي</button>
              </form>
            </section>

            <form method="post" action="/portal/do/lost-ok" className="lost-ok">
              <button type="submit">وصلتُ / وجدتُ المجموعة</button>
              <small>يُغلق البلاغ ويطمئن المشرف.</small>
            </form>
          </>
        ) : (
          <form method="post" action="/portal/do/lost" className="lost-report">
            {can.pilgrims.length > 1 && (
              <fieldset className="lost-who">
                <legend>من التائه؟</legend>
                {can.pilgrims.map((p, i) => (
                  <label key={p.id}><input type="radio" name="pilgrimId" value={p.id} defaultChecked={i === 0} /><span>{p.name}</span></label>
                ))}
              </fieldset>
            )}
            <LostLocate />
            <button type="submit" className="lost-go">أبلغ مشرفي الآن</button>
            <p className="lost-hint">يصل البلاغ إلى المشرف ومكتب الحملة مع موقعك إن أمكن تحديده.</p>
            {tel && <a className="lost-call quiet" href={`tel:${tel}`}>أو اتصل بالمشرف مباشرة</a>}
          </form>
        )}

        <section className="lost-guard" aria-labelledby="lost-guard-h">
          <h2 id="lost-guard-h">بطاقة الإرشاد <small>اعرضها على أي حارس أو موظف</small></h2>
          <div className="lost-card">
            <p className="lc-ask" lang="ar">أنا تائه، أرجو الاتصال بـ</p>
            <p className="lc-ask" lang="en" dir="ltr">I am lost, please call</p>
            <p className="lc-ask" lang="ur" dir="rtl">میں راستہ بھول گیا ہوں، براہ کرم اس نمبر پر کال کریں</p>
            {card.supervisor && <p className="lc-phone"><span>{card.supervisor.name}</span><b dir="ltr">{card.supervisor.phone}</b></p>}
            {card.office && (!card.supervisor || card.office !== card.supervisor.phone) && <p className="lc-phone office"><span>مكتب الحملة · Office</span><b dir="ltr">{card.office}</b></p>}
            <dl>
              <div><dt>الاسم · Name</dt><dd>{card.name}</dd></div>
              <div><dt>الحملة · Group</dt><dd>{card.campaign}</dd></div>
              {card.hotel && <div><dt>الفندق · Hotel</dt><dd>{card.hotel}</dd></div>}
              {card.room && <div><dt>الغرفة · Room</dt><dd dir="ltr">{card.room}</dd></div>}
            </dl>
          </div>
          <div className="lost-print"><PrintButton label="اطبع البطاقة أو احفظها" /></div>
        </section>

        <Link className="back wide" href="/portal">العودة إلى حجزي</Link>
      </main>
    </div>
  )
}
