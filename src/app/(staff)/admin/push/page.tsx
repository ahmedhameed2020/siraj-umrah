import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { PUSH_TEMPLATES, canSendPush } from '@/lib/push'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تنبيهات المعتمرين' }

interface TripRow { id: string; name: string; depart_date: string; return_date: string; bookings: number; reached: number }
interface LogRow { trip_name: string; kind: string; title: string; sent: number; failed: number; created_at: string; staff: string }

const KINDS = [
  ['night_before', 'تذكير ليلة السفر'],
  ['miqat', 'تذكير قبل الميقات'],
  ['custom', 'رسالة أكتبها'],
] as const

export default async function PushPage({ searchParams }: { searchParams: Promise<{ sent?: string; failed?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const today = qatarDate(new Date())
  const since = qatarDate(new Date(Date.now() - 14 * 86_400_000))
  const [trips, log, flash] = await Promise.all([
    db.all<TripRow>(
      `SELECT t.id, t.name, t.depart_date, t.return_date,
              (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.id AND b.status IN ('pending', 'review', 'paid')) AS bookings,
              (SELECT COUNT(DISTINCT s.booking_id) FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id
                 WHERE b.trip_id = t.id AND b.status IN ('pending', 'review', 'paid')) AS reached
       FROM trips t WHERE t.depart_date >= ? ORDER BY t.depart_date LIMIT 12`, since),
    db.all<LogRow>(
      `SELECT t.name AS trip_name, l.kind, l.title, l.sent, l.failed, l.created_at, COALESCE(s.name, '') AS staff
       FROM push_log l JOIN trips t ON t.id = l.trip_id LEFT JOIN staff s ON s.id = l.staff_id ORDER BY l.created_at DESC LIMIT 10`),
    searchParams,
  ])
  const supervisor = staff.role === 'supervisor'
  const kinds = KINDS.filter(([k]) => !supervisor || k !== 'custom')
  const open = trips.filter((t) => canSendPush(staff.role, 'miqat', t, today))

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div>
        <h1 className="h">تنبيهات المعتمرين</h1>
        <p>تصل إلى جوالات المعتمرين الذين فعّلوا التنبيهات من صفحة «حجزي» في التطبيق المثبّت. الضغط على التنبيه يفتح الصفحة المناسبة.</p>
      </div></header>

      {flash.sent != null && <p className="adm-ok" role="status">أُرسل التنبيه، ووصل إلى {flash.sent} من الأجهزة{Number(flash.failed) > 0 ? `، وتعذّر ${flash.failed}` : ''}.</p>}
      {flash.error === 'none' && <p className="reg-warn" role="alert">لم يفعّل أحد في هذه الرحلة التنبيهات بعد، فلم يُرسل شيء. اطلب منهم تفعيلها من صفحة «حجزي».</p>}
      {flash.error === 'empty' && <p className="reg-warn" role="alert">اكتب نص الرسالة قبل الإرسال.</p>}
      {flash.error === 'trip' && <p className="reg-warn" role="alert">اختر الرحلة.</p>}
      {flash.error === 'scope' && <p className="reg-warn" role="alert">هذا التنبيه ليس من صلاحيتك. المشرف يرسل التذكيرات الجاهزة فقط، ولرحلة تبدأ خلال يومين أو جارية الآن.</p>}
      {open.length === 0 && <p className="adm-empty">لا توجد رحلة تبدأ خلال يومين أو جارية الآن.</p>}
      {supervisor && <p className="reg-hint">بصفتك مشرفًا ترسل التذكيرات الجاهزة لرحلة تبدأ خلال يومين أو جارية الآن. الرسائل الأخرى يرسلها فريق الحجوزات.</p>}

      <form method="post" action="/admin/do/push-send" className="adm-form">
        <h2>إرسال تنبيه</h2>
        <label className="adm-field"><span>الرحلة</span>
          <select name="tripId" required defaultValue="">
            <option value="" disabled>اختر الرحلة</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.name} · {dayMonth(t.depart_date)} · مفعّل عند {t.reached} من {t.bookings} حجز</option>)}
          </select>
        </label>
        <fieldset className="adm-field"><legend>نوع التنبيه</legend>
          {kinds.map(([k, label], i) => (
            <label key={k} className="adm-radio"><input type="radio" name="kind" value={k} defaultChecked={i === 0} /> <span><b>{label}</b>{k !== 'custom' && <small>{PUSH_TEMPLATES[k].title}: {PUSH_TEMPLATES[k].body}</small>}</span></label>
          ))}
        </fieldset>
        {!supervisor && <label className="adm-field"><span>نص الرسالة (لـ«رسالة أكتبها» فقط)</span>
          <textarea name="body" rows={3} maxLength={170} placeholder="مثال: تتحرك الحافلة بعد صلاة الفجر مباشرة من مقر الحملة." />
        </label>}
        <div className="adm-row"><button className="btn" type="submit">أرسل التنبيه</button></div>
      </form>

      {log.length > 0 && (
        <section className="adm-person">
          <h2>آخر ما أُرسل</h2>
          <ul className="adm-list">
            {log.map((l) => (
              <li key={l.created_at}><b>{l.title}</b> · {l.trip_name} · وصل {l.sent}{l.failed ? `، تعذّر ${l.failed}` : ''} · {l.staff} · {new Date(l.created_at).toLocaleString('ar-QA', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })}</li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
