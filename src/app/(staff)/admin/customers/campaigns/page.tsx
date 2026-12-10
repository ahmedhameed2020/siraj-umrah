import Link from 'next/link'
import { SEGMENT_NAMES, dailyCap, listCampaigns, sentToday } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { qatarStamp } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'
import { campaignBookings } from '@/lib/discounts'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإعلانات المرسلة' }

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db, ['admin', 'booking'])
  const { error } = await searchParams
  const today = qatarDate(new Date())
  const [list, cap, todayCount, brought] = await Promise.all([listCampaigns(db), dailyCap(db), sentToday(db, today), campaignBookings(db)])
  const booked = new Map(brought.map((b) => [b.campaign_id, b.bookings]))
  return (
    <main className="adm-main crm-page">
      <Link className="adm-link adm-back" href="/admin/customers">→ العملاء</Link>
      <header className="adm-top"><div><h1 className="h">الإعلانات المرسلة</h1><p>أُرسل اليوم {todayCount.toLocaleString('ar-EG')} من حد {cap.toLocaleString('ar-EG')} رسالة.</p></div></header>
      {error && <p className="reg-warn" role="alert">الحد بين 1 و500 رسالة في اليوم.</p>}
      {list.length ? (
        <ul className="crm-list">
          {list.map((k) => (
            <li key={k.id}>
              <Link href={`/admin/customers/send/${k.id}`}>
                <span className="crm-row-main"><b>{k.name}</b><small>إلى «{SEGMENT_NAMES[k.segment]}» · أُرسل {Number(k.sent).toLocaleString('ar-EG')}{Number(k.skipped) ? `، تُخطّي ${Number(k.skipped).toLocaleString('ar-EG')}` : ''}{booked.get(k.id) ? ` · جاء منه ${booked.get(k.id)!.toLocaleString('ar-EG')} حجز بكوبونه` : ''} · {qatarStamp(k.created_at)}</small></span>
                <span className="staff-chevron" aria-hidden="true">‹</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="adm-empty">لم يُرسل أي إعلان بعد. اختر قائمة من صفحة العملاء ثم «أرسل لهم إعلانًا».</p>}
      {staff.role === 'admin' && (
        <form method="post" action="/admin/do/crm-cap" className="adm-form staff-sec" id="cap">
          <h2>حد الإرسال اليومي</h2>
          <p className="staff-note">عدد الرسائل التي تخرج من رقم الحملة في اليوم الواحد، من كل الإعلانات. الإكثار من رقم عادي قد يقيّده واتساب.</p>
          <input type="hidden" name="back" value="/admin/customers/campaigns" />
          <label className="f">الحد<input name="cap" type="number" min={1} max={500} defaultValue={cap} inputMode="numeric" /></label>
          <div><button className="back" type="submit">حفظ</button></div>
        </form>
      )}
    </main>
  )
}
