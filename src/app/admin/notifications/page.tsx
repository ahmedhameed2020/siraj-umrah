import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import { PageHead } from '@/components/form/Form'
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
  // Arabic counting: one, two (dual), three to ten (plural), eleven and up (singular).
  const count = (n: number, one: string, two: string, few: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`
  if (minutes < 1) return 'الآن'
  if (minutes < 60) return `منذ ${count(minutes, 'دقيقة', 'دقيقتين', 'دقائق')}`
  if (minutes < 60 * 24) return `منذ ${count(Math.round(minutes / 60), 'ساعة', 'ساعتين', 'ساعات')}`
  return `منذ ${count(Math.round(minutes / 1440), 'يوم', 'يومين', 'أيام')}`
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const now = new Date()
  const fq = (await searchParams).f
  const filter = fq === 'docs' || fq === 'bookings' ? fq : 'all'
  const trip = await pickTrip(db, qatarDate(now))
  const [seen, events, alerts] = await Promise.all([
    db.first<{ at: string | null }>('SELECT notifications_seen_at AS at FROM staff WHERE id = ?', staff.id),
    listNotifications(db),
    trip ? tripAlerts(db, trip.id, now) : Promise.resolve({ expiring: [], passports: [] }),
  ])
  await markNotificationsSeen(db, staff.id, now)
  const isNew = (createdAt: string) => createdAt > (seen?.at ?? '')

  // Group by Qatar day: today, yesterday, then the date.
  const day = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10)
  const today = day(now.toISOString()), yesterday = day(new Date(now.getTime() - 86_400_000).toISOString())
  const dayLabel = (d: string) => d === today ? 'اليوم' : d === yesterday ? 'أمس' : new Date(`${d}T12:00:00Z`).toLocaleDateString('ar-QA-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const show = filter === 'docs' ? events.filter((n) => n.kind === 'document.uploaded') : filter === 'bookings' ? events.filter((n) => n.kind !== 'document.uploaded') : events
  const days: { day: string; items: typeof show }[] = []
  for (const n of show) { const d = day(n.created_at); const g = days.find((x) => x.day === d); if (g) g.items.push(n); else days.push({ day: d, items: [n] }) }
  const fresh = events.filter((n) => isNew(n.created_at)).length
  const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('ar-QA-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const Ico = ({ kind }: { kind: string }) => (
    <span className={`ntf-ico${kind === 'document.uploaded' ? ' doc' : ''}`} aria-hidden="true">
      <AdmIcon name={kind === 'document.uploaded' ? 'docs' : kind === 'booking.expired' ? 'clock' : 'people'} size={19} />
    </span>
  )

  return (
    <main className="adm-main ntf-page">
      <PageHead title="الإشعارات" sub={fresh ? `${fresh} جديدة منذ آخر زيارة` : 'لا جديد منذ آخر زيارة'} />

      {(alerts.expiring.length > 0 || alerts.passports.length > 0) && (
        <>
          <h2 className="ntf-day">يحتاج متابعة</h2>
          <div className="ntf-follow">
            {alerts.expiring.map((b) => {
              const gone = b.hold_until < now.toISOString()
              return (
                <Link key={b.id} href={`/admin/bookings/${b.id}`} className={gone ? 'danger' : undefined}>
                  <span className="ntf-ico" aria-hidden="true"><AdmIcon name="clock" size={19} /></span>
                  <span><b>{gone ? 'انتهت مهلة الدفع' : 'مهلة الدفع تنتهي خلال يوم'}</b><small>{b.lead_name} · <span dir="ltr">{b.number}</span></small></span>
                </Link>
              )
            })}
            {alerts.passports.map((p, i) => (
              <Link key={i} href={`/admin/bookings/${p.booking_id}`}>
                <span className="ntf-ico" aria-hidden="true"><AdmIcon name="passport" size={19} /></span>
                <span><b>جواز ينتهي قريبًا</b><small>{p.name_ar} · ينتهي {longDate(p.passport_expiry)} · <span dir="ltr">{p.number}</span></small></span>
              </Link>
            ))}
          </div>
        </>
      )}

      {events.length > 0 && (
        <nav className="fx-tabs" aria-label="نوع الإشعار">
          <Link href="/admin/notifications" aria-current={filter === 'all' ? 'page' : undefined}>الكل<small>{events.length}</small></Link>
          <Link href="/admin/notifications?f=bookings" aria-current={filter === 'bookings' ? 'page' : undefined}>الحجوزات<small>{events.filter((n) => n.kind !== 'document.uploaded').length}</small></Link>
          <Link href="/admin/notifications?f=docs" aria-current={filter === 'docs' ? 'page' : undefined}>المستندات<small>{events.filter((n) => n.kind === 'document.uploaded').length}</small></Link>
        </nav>
      )}

      {events.length === 0 ? <p className="adm-empty">لا توجد إشعارات بعد. تظهر هنا الحجوزات الجديدة والمستندات المرفوعة.</p> : days.map((g) => (
        <section key={g.day}>
          <h2 className="ntf-day">{dayLabel(g.day)}</h2>
          <ul className="ntf-list">
            {g.items.map((n) => (
              <li key={n.id}>
                <Link href={`/admin/bookings/${n.booking_id}${n.kind === 'document.uploaded' ? '?tab=docs' : ''}`} className={isNew(n.created_at) ? 'fresh' : undefined}>
                  <Ico kind={n.kind} />
                  <span className="ntf-text"><b>{n.kind === 'document.uploaded' ? `مستند جديد: ${n.text}` : n.text}</b><small dir="ltr" style={{ textAlign: 'right' }}>{n.number}</small></span>
                  {isNew(n.created_at) && <span className="ntf-dot" aria-label="جديد" />}
                  <span className="ntf-time">{ago(n.created_at, now.getTime())}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}
