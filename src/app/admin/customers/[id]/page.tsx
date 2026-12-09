import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SEGMENT_NAMES, getCustomer } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { dayMonth, qatarStamp, showPhone, sinceLabel } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'عميل' }

const SERVICE = { trip: 'بلا تأشيرة', trip_visa: 'بتأشيرة', visa_only: 'تأشيرة فقط' } as Record<string, string>
const STATUS = { pending: 'بانتظار الدفع', review: 'قيد المراجعة', paid: 'مؤكَّد', expired: 'انتهت مهلته', cancelled: 'ملغى' } as Record<string, string>
const SOURCE = { import: 'من الاستيراد', booking: 'من الحجوزات', manual: 'أُضيف يدويًّا' } as Record<string, string>

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const { id } = await params
  const now = new Date()
  const c = await getCustomer(db, id, qatarDate(now))
  if (!c) notFound()
  const { done } = await searchParams
  const digits = c.phone.replace(/\D/g, '')

  return (
    <main className="adm-main crm-page">
      <Link className="adm-link adm-back" href="/admin/customers">→ العملاء</Link>
      <header className="adm-top staff-head">
        <div>
          <h1 className="h">{c.name ?? <span dir="ltr">{showPhone(c.phone)}</span>}</h1>
          <p dir="ltr" className="crm-phone">{showPhone(c.phone)}</p>
        </div>
        <span className={`staff-flag crm-flag crm-${c.segment}`}>{SEGMENT_NAMES[c.segment]}</span>
      </header>
      {done && <p className="adm-ok" role="status">{done === 'added' ? 'أُضيف الرقم.' : 'حُفظ.'}</p>}
      {c.do_not_contact ? <p className="reg-warn">طلب ألّا نراسله: لا يظهر في قوائم الإرسال.</p> : null}

      <div className="crm-actions">
        <a className="btn staff-wa" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">واتساب</a>
        <a className="back" href={`tel:+${digits}`}>اتصال</a>
      </div>

      <section className="adm-form staff-sec" aria-labelledby="c-trips">
        <h2 id="c-trips">رحلاته معنا</h2>
        {c.bookings.length ? (
          <ul className="crm-bookings">
            {c.bookings.map((b) => (
              <li key={b.booking_id}>
                <Link href={`/admin/bookings/${b.booking_id}`}>
                  <span><b>{b.trip}</b> · {dayMonth(b.depart)}<small>{SERVICE[b.service] ?? ''} · {b.people.toLocaleString('ar-EG')} {b.people > 2 ? 'أفراد' : b.people === 2 ? 'فردان' : 'فرد'} · {STATUS[b.status] ?? b.status}</small></span>
                  <span className="crm-num" dir="ltr">{b.number} ‹</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="staff-note">لا حجوزات بهذا الرقم بعد.</p>}
      </section>

      <form method="post" action="/admin/do/crm-update" className="adm-form staff-sec">
        <h2>البيانات والملاحظة</h2>
        <input type="hidden" name="contactId" value={c.id} />
        <label className="f">الاسم<input name="name" type="text" defaultValue={c.name ?? ''} autoComplete="off" /></label>
        <label className="f">ملاحظة <small>لا يغيّرها أي استيراد</small><textarea name="note" rows={3} defaultValue={c.note ?? ''} maxLength={500} /></label>
        <label className="crm-check"><input type="checkbox" name="dnc" value="1" defaultChecked={!!c.do_not_contact} /> <span><b>لا تراسلني</b><small>طلب ألّا نرسل له إعلانات</small></span></label>
        <div><button className="back" type="submit">حفظ</button></div>
      </form>

      {(c.label || c.last_message_at || c.source) && (
        <section className="adm-form staff-sec" aria-labelledby="c-src">
          <h2 id="c-src">{c.source === 'import' ? 'من «واصل» أو الاستيراد' : 'المصدر'}</h2>
          <dl className="crm-kv">
            {c.label && <div><dt>التصنيف</dt><dd>{c.label}</dd></div>}
            {c.last_message_at && <div><dt>آخر رسالة</dt><dd>{qatarStamp(c.last_message_at)} ({sinceLabel(c.last_message_at, now)})</dd></div>}
            <div><dt>أُضيف</dt><dd>{SOURCE[c.source]} · {qatarStamp(c.created_at)}</dd></div>
          </dl>
        </section>
      )}

      <section className="adm-form staff-sec" aria-labelledby="c-sent">
        <h2 id="c-sent">ما أُرسل له</h2>
        {c.sends.length ? (
          <ol className="staff-log">{c.sends.map((s, i) => <li key={i}><span>{s.name}{s.kind === 'skipped' ? <small> — تُخطّي</small> : null}</span><time dateTime={s.sent_at}>{qatarStamp(s.sent_at)}</time></li>)}</ol>
        ) : <p className="staff-note">لم يُرسل له أي إعلان من هنا بعد.</p>}
      </section>
    </main>
  )
}
