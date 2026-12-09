import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { MIN_PUBLISH_RATING, listQuotes } from '@/lib/quotes'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كلام المعتمرين' }

const ERRORS: Record<string, string> = { no_consent: 'لم يوافق المعتمر على النشر.', low_rating: `لا يُنشر رأي تقييمه أقل من ${MIN_PUBLISH_RATING} نجوم.`, not_found: 'لم نجد هذا الرأي.' }

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db, ['admin', 'booking'])
  const admin = staff.role === 'admin'
  const [quotes, q] = await Promise.all([listQuotes(db), searchParams])
  const count = (f: (x: (typeof quotes)[number]) => boolean) => quotes.filter(f).length

  return (
    <main className="adm-main crm-page" data-title="كلام المعتمرين">
      <header className="adm-top crm-head">
        <div><h1 className="h">كلام المعتمرين</h1><p>آراء المعتمرين بعد عودتهم، بكلماتهم كما كتبوها. يُنشر الرأي باسم صاحبه الأول فقط، إذا وافق هو ونشره المدير. وإذا سحب موافقته اختفى فورًا.</p></div>
      </header>
      {q.done && <p className="adm-ok" role="status">{q.done === 'published' ? 'نُشر. يظهر الآن في الصفحة الرئيسية وفي قالب «قالوا عنّا».' : 'أُخفي.'}</p>}
      {q.error && <p className="reg-warn" role="alert">{ERRORS[q.error] ?? 'تعذّر الحفظ.'}</p>}

      <div className="ref-stats">
        <div><small>جديد</small><b>{count((x) => x.status === 'new')}</b></div>
        <div><small>منشور</small><b>{count((x) => x.status === 'published' && !!x.consent)}</b></div>
        <div><small>بلا موافقة</small><b>{count((x) => !x.consent)}</b></div>
        <div><small>أقل من {MIN_PUBLISH_RATING} نجوم</small><b>{count((x) => x.rating < MIN_PUBLISH_RATING)}</b></div>
      </div>

      {quotes.length ? (
        <ul className="quote-list">
          {quotes.map((x) => {
            const canPublish = admin && !!x.consent && x.rating >= MIN_PUBLISH_RATING && x.status !== 'published'
            const live = x.status === 'published' && !!x.consent
            return (
              <li key={x.id} className={x.rating < MIN_PUBLISH_RATING ? 'low' : undefined}>
                <p className="quote-head">
                  <b>{x.first_name}</b>
                  <span className="quote-stars" aria-label={`${x.rating} من 5`}>{'★'.repeat(x.rating)}{'☆'.repeat(5 - x.rating)}</span>
                  <span className={`quote-tag ${live ? 'on' : x.consent ? 'wait' : 'off'}`}>{live ? 'منشور' : !x.consent ? 'لم يوافق · للمكتب فقط' : x.status === 'hidden' ? 'مُخفى' : 'موافق على النشر'}</span>
                </p>
                <blockquote>{x.text}</blockquote>
                <p className="quote-meta">{x.trip_name} · {dayMonth(x.depart_date)} · <Link href={`/admin/bookings/${x.booking_id}`}>حجز <span dir="ltr">{x.number}</span></Link></p>
                {admin && (canPublish || x.status === 'published' || x.status === 'new') && (
                  <div className="quote-actions">
                    {canPublish && <form method="post" action="/admin/do/quote-publish"><input type="hidden" name="id" value={x.id} /><button className="btn" type="submit">انشر</button></form>}
                    {x.status !== 'hidden' && <form method="post" action="/admin/do/quote-hide"><input type="hidden" name="id" value={x.id} /><button className="back" type="submit">{x.status === 'published' ? 'أوقف النشر' : 'أخفِ'}</button></form>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : <p className="adm-empty">لا آراء بعد. يظهر للمعتمر نموذج الرأي في «حجزي» بعد عودته من الرحلة.</p>}
    </main>
  )
}
