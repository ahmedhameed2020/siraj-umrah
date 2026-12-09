import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SendNext } from '@/components/SendNext'
import { SEGMENT_NAMES, campaignQueue, personalise, waLink } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { showPhone } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإرسال' }

const ERRORS: Record<string, string> = {
  cap: 'وصلت حد اليوم. أكمل غدًا من حيث توقفت.', blocked: 'هذا الرقم طلب ألّا نراسله، فتُخطّي.', not_found: 'لم نجد هذا الشخص.',
}

export default async function SendPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db, ['admin', 'booking'])
  const { id } = await params
  const { error } = await searchParams
  const q = await campaignQueue(db, id, qatarDate(new Date()))
  if (!q) notFound()
  const handled = q.sent + q.skipped
  const total = handled + q.left
  const pct = total ? Math.round((handled / total) * 100) : 100
  const text = q.next ? personalise(q.campaign.message, q.next.name) : ''

  return (
    <main className="adm-main crm-page">
      <Link className="adm-link adm-back" href="/admin/customers/campaigns">→ الإعلانات المرسلة</Link>
      <header className="adm-top"><div><h1 className="h">{q.campaign.name}</h1><p>إلى «{SEGMENT_NAMES[q.campaign.segment]}» · أُرسل {q.sent.toLocaleString('ar-EG')}، تُخطّي {q.skipped.toLocaleString('ar-EG')}، باقٍ {q.left.toLocaleString('ar-EG')}</p></div></header>
      {error && ERRORS[error] && <p className="reg-warn" role="alert">{ERRORS[error]}</p>}

      <div className="crm-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدّم الإرسال"><span style={{ inlineSize: `${pct}%` }} /></div>
      <p className="staff-note">اليوم: باقٍ {q.todayLeft.toLocaleString('ar-EG')} من حد {q.cap.toLocaleString('ar-EG')} رسالة.{staff.role === 'admin' ? ' ' : ''}{staff.role === 'admin' && <Link href="/admin/customers/campaigns#cap">تغيير الحد</Link>}</p>

      {!q.next ? (
        <section className="crm-card crm-empty"><h2>اكتمل الإرسال</h2><p>وصل الإعلان لكل من في القائمة. من يدخل القائمة لاحقًا يظهر هنا.</p><Link className="back" href="/admin/customers">العملاء</Link></section>
      ) : q.todayLeft === 0 ? (
        <section className="crm-card crm-empty"><h2>اكتمل حد اليوم</h2><p>أكمل غدًا من حيث توقفت، حتى يبقى رقم الحملة بعيدًا عن التقييد.</p></section>
      ) : (
        <section className="crm-card crm-next" aria-live="polite">
          <p className="staff-note">التالي</p>
          <h2>{q.next.name ?? <span dir="ltr">{showPhone(q.next.phone)}</span>}</h2>
          <p dir="ltr" className="crm-phone">{showPhone(q.next.phone)}</p>
          <pre className="crm-msg">{text}</pre>
          <div className="crm-actions crm-actions-center">
            <SendNext href={waLink(q.next.phone, text)} campaignId={q.campaign.id} contactId={q.next.id} />
            <form method="post" action="/admin/do/crm-send">
              <input type="hidden" name="campaignId" value={q.campaign.id} />
              <input type="hidden" name="contactId" value={q.next.id} />
              <input type="hidden" name="kind" value="skipped" />
              <button className="back" type="submit">تخطّي</button>
            </form>
          </div>
          <small className="staff-note">تُفتح المحادثة والرسالة جاهزة، فاضغط «إرسال» في واتساب ثم ارجع هنا. تكمل من حيث توقفت في أي وقت.</small>
        </section>
      )}
    </main>
  )
}
