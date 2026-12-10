import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dayMonth, money } from '@/lib/format'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { requireStaff } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تذكير بالدفع' }
interface Row { id: string; number: string; amount: number | null; paid: number; lead_name: string; lead_phone: string | null; trip_name: string; depart_date: string }

export default async function RemindPage({ searchParams }: { searchParams: Promise<{ ids?: string; back?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const q = await searchParams
  const ids = (q.ids ?? '').split(',').filter((x) => /^[\w-]{8,64}$/.test(x)).slice(0, 60)
  const [rows, templates, settings] = await Promise.all([
    ids.length ? db.all<Row>(
      `SELECT b.id, b.number, b.amount, (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS paid,
              l.name_ar AS lead_name, l.phone AS lead_phone, t.name AS trip_name, t.depart_date
       FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 JOIN trips t ON t.id = b.trip_id
       WHERE b.id IN (${ids.map(() => '?').join(', ')}) AND b.status IN ('pending', 'review', 'paid') ORDER BY b.number`, ...ids) : Promise.resolve([]),
    getTemplates(db), getSettings(db),
  ])
  const body = templates.find((t) => t.key === 'pay_reminder')?.body ?? ''
  const due = rows.filter((r) => r.amount != null && r.amount - r.paid > 0)
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/bookings">→ المسجلون</Link>
      <header className="adm-top"><div><h1 className="h">تذكير بالدفع</h1><p>اضغط على كل اسم ليفتح واتساب والرسالة جاهزة، ثم ارجع للتالي.</p></div></header>
      {due.length === 0 && <p className="adm-empty">لا أحد من المحدَّدين عليه مبلغ متبقٍّ.</p>}
      <section className="task">
        <ul>{due.map((r, i) => {
          const remaining = r.amount! - r.paid
          const text = renderTemplate(body, { 'الاسم': r.lead_name, 'رقم_الحجز': r.number, 'الرحلة': r.trip_name, 'تاريخ_السفر': dayMonth(r.depart_date), 'المبلغ': money(r.amount!), 'المدفوع': money(r.paid), 'المتبقي': money(remaining), 'رقم_المكتب': settings.phone ?? '', 'مكان_التجمع': settings.meeting_point ?? '' })
          return (
            <li key={r.id}>
              <span><b>{i + 1}. {r.lead_name}</b><small>باقٍ {money(remaining)} ريال · <span dir="ltr">{r.number}</span></small></span>
              {r.lead_phone ? <a className="back" target="_blank" rel="noreferrer" href={whatsappLink(r.lead_phone, text)}>أرسل</a> : <small>بلا جوال</small>}
            </li>
          )
        })}</ul>
      </section>
    </main>
  )
}
