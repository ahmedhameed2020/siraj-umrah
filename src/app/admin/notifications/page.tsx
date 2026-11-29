import Link from 'next/link'
import { getDb } from '@/lib/env'
import { listNotifications, markNotificationsSeen, tripAlerts } from '@/lib/notifications'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإشعارات' }

/** "منذ 5 دقائق" from an ISO timestamp. */
function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return 'الآن'
  if (minutes < 60) return `منذ ${minutes} دقيقة`
  if (minutes < 60 * 24) return `منذ ${Math.round(minutes / 60)} ساعة`
  return `منذ ${Math.round(minutes / 1440)} يوم`
}

export default async function NotificationsPage() {
  const db = await getDb()
  const staff = await requireStaff(db)
  const now = new Date()
  const trip = await pickTrip(db, qatarDate(now))
  const [seen, events, alerts] = await Promise.all([
    db.first<{ at: string | null }>('SELECT notifications_seen_at AS at FROM staff WHERE id = ?', staff.id),
    listNotifications(db),
    trip ? tripAlerts(db, trip.id, now) : Promise.resolve({ expiring: [], passports: [] }),
  ])
  await markNotificationsSeen(db, staff.id, now)
  const isNew = (createdAt: string) => createdAt > (seen?.at ?? '')

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div><h1 className="h">الإشعارات</h1></div></header>

      {(alerts.expiring.length > 0 || alerts.passports.length > 0) && (
        <section className="adm-person">
          <h2>يحتاج متابعة</h2>
          <ul className="adm-notes">
            {alerts.expiring.map((b) => (
              <li key={b.id}><Link href={`/admin/bookings/${b.id}`}><mark>مهلة الدفع {b.hold_until < now.toISOString() ? 'انتهت' : 'تنتهي خلال يوم'}</mark> {b.lead_name} · <span dir="ltr">{b.number}</span></Link></li>
            ))}
            {alerts.passports.map((p, i) => (
              <li key={i}><Link href={`/admin/bookings/${p.booking_id}`}><mark>جواز ينتهي قريبًا</mark> {p.name_ar} · ينتهي <span dir="ltr">{p.passport_expiry}</span> · <span dir="ltr">{p.number}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      {events.length === 0 ? <p className="adm-empty">لا توجد إشعارات بعد. ستظهر هنا الحجوزات الجديدة والمستندات المرفوعة.</p> : (
        <ul className="adm-list">
          {events.map((n) => (
            <li key={n.id}>
              <Link href={`/admin/bookings/${n.booking_id}`} className={isNew(n.created_at) ? 'fresh' : undefined}>
                <span className="adm-row"><strong>{n.kind === 'document.uploaded' ? `مستند جديد: ${n.text}` : n.text}</strong>{isNew(n.created_at) && <span className="tag paid">جديد</span>}</span>
                <span className="adm-row sub"><span dir="ltr">{n.number}</span><span>{ago(n.created_at, now.getTime())}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
