import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dayMonth, money } from '@/lib/format'
import { referralOverview, referralSettings } from '@/lib/referrals'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ادعُ أهلك' }

const STATUS: Record<string, string> = { pending: 'حجز · لم يدفع', review: 'حجز · الإيصال قيد المراجعة', paid: 'دفع · ينتظر السفر', expired: 'انتهت المهلة', cancelled: 'أُلغي' }

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db, ['admin', 'booking'])
  const admin = staff.role === 'admin'
  const [o, s, q] = await Promise.all([referralOverview(db, new Date()), referralSettings(db), searchParams])

  return (
    <main className="adm-main crm-page" data-title="ادعُ أهلك">
      <header className="adm-top crm-head">
        <div><h1 className="h">ادعُ أهلك</h1><p>لكل معتمر سافر معنا كود شخصي في «حجزي». قريبه يأخذ خصمًا على أول حجز، وهو يأخذ رصيدًا حين يسافر قريبه.</p></div>
      </header>
      {q.done && <p className="adm-ok" role="status">حُفظت الإعدادات.</p>}
      {q.error && <p className="reg-warn" role="alert">تحقق من الأرقام: كل مبلغ من 1 إلى 10000، والحد من 1 إلى 100.</p>}

      <div className="ref-stats">
        <div><small>أكواد</small><b>{o.codes}</b></div>
        <div><small>فتحوا الرابط</small><b>{o.opens}</b></div>
        <div><small>حجزوا</small><b>{o.booked}</b></div>
        <div><small>سافروا</small><b>{o.travelled}</b></div>
      </div>
      {admin && (
        <p className="staff-note">خُصم للأقارب {money(o.money.off)} ر.ق · رصيد مكتسَب {money(o.money.rewards)} ر.ق · منه استُخدم {money(o.money.spent)} ر.ق</p>
      )}

      <h2 className="staff-group">الدعوات</h2>
      {o.lines.length ? (
        <ul className="crm-list">
          {o.lines.map((l) => (
            <li key={l.booking_id} className={l.status === 'expired' || l.status === 'cancelled' ? 'disc-off' : undefined}>
              <Link href={`/admin/bookings/${l.booking_id}`}>
                <span className="crm-row-main">
                  <span><b>{l.inviter ?? '—'}</b> ← <b>{l.relative ?? '—'}</b></span>
                  <small><code className="disc-code-tag" dir="ltr">{l.code}</code> · حجز <span dir="ltr">{l.number}</span> · {dayMonth(l.created_at.slice(0, 10))}</small>
                </span>
                <span className="staff-note">{l.travelled ? (l.reward ? (admin ? `سافر · رصيد ${money(l.reward)}` : 'سافر · كُسب الرصيد') : 'سافر · تجاوز الحد السنوي') : STATUS[l.status] ?? l.status}</span>
                <span className="staff-chevron" aria-hidden="true">‹</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="adm-empty">لا دعوات بعد. تظهر هنا حين يحجز أحد بكود دعوة.</p>}

      {admin && (
        <form method="post" action="/admin/do/referral-settings" className="adm-form staff-sec" id="settings">
          <h2>المبالغ</h2>
          <p className="staff-note">تغيير خصم القريب يسري على الأكواد من الآن، ولا يغيّر حجوزات سُجّلت. الرصيد يُكسب مرة عن كل قريب سافر، حتى الحد في السنة.</p>
          <label className="f">خصم القريب (ر.ق)<input name="off" type="number" min={1} max={10000} defaultValue={s.off} inputMode="numeric" required /></label>
          <label className="f">رصيد صاحب الدعوة (ر.ق)<input name="reward" type="number" min={1} max={10000} defaultValue={s.reward} inputMode="numeric" required /></label>
          <label className="f">أقصى عدد مكافآت في السنة<input name="cap" type="number" min={1} max={100} defaultValue={s.cap} inputMode="numeric" required /></label>
          <div><button className="back" type="submit">حفظ</button></div>
        </form>
      )}
    </main>
  )
}
