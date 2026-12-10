import Link from 'next/link'
import { getDb } from '@/lib/env'
import { sinceLabel } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { ROLE_NAMES, isLocked, listStaff, type StaffListRow } from '@/lib/staff'
import { ROLE_LINE, STAFF_ERRORS } from './roles'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الموظفون' }

function Card({ s, now }: { s: StaffListRow; now: Date }) {
  const locked = isLocked(s, now)
  const flag = !s.active ? null
    : locked ? <span className="staff-flag danger">مقفول مؤقتًا</span>
    : s.must_change ? <span className="staff-flag warn">لم يغيّر كلمة المرور</span> : null
  return (
    <li>
      <Link href={`/admin/staff/${s.id}`} className={`staff-card${locked ? ' is-danger' : s.must_change && s.active ? ' is-warn' : ''}`}>
        <span className="staff-avatar" aria-hidden="true">{s.name.trim().charAt(0)}</span>
        <span className="staff-card-main">
          <span className="staff-card-name"><b>{s.name}</b>{flag}</span>
          <small>{ROLE_NAMES[s.role]} · {locked ? 'محاولات دخول خاطئة كثيرة' : s.last_login_at ? `آخر دخول ${sinceLabel(s.last_login_at, now)}` : 'لم يدخل بعد'}</small>
        </span>
        <span className="staff-chevron" aria-hidden="true">‹</span>
      </Link>
    </li>
  )
}

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  const me = await requireStaff(db, ['admin'])
  const [staff, { error }] = await Promise.all([listStaff(db), searchParams])
  const now = new Date()
  const others = staff.filter((s) => s.id !== me.id)
  const attention = others.filter((s) => s.active && (isLocked(s, now) || s.must_change))
  const active = others.filter((s) => s.active && !attention.includes(s))
  const off = others.filter((s) => !s.active)
  return (
    <main className="adm-main staff-page">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top">
        <div><h1 className="h">الموظفون</h1><p>{ROLE_LINE}</p></div>
        <Link className="btn" href="/admin/staff/new">+ إضافة موظف</Link>
      </header>
      {error && STAFF_ERRORS[error] && <p className="reg-warn" role="alert">{STAFF_ERRORS[error]}</p>}

      {!others.length && <p className="adm-empty">لا يوجد موظفون غيرك بعد. أضف أول زميل ليبدأ العمل معك.</p>}
      {attention.length > 0 && <section aria-labelledby="st-a"><h2 id="st-a" className="staff-group">يحتاج انتباهك</h2><ul className="staff-list">{attention.map((s) => <Card key={s.id} s={s} now={now} />)}</ul></section>}
      {active.length > 0 && <section aria-labelledby="st-b"><h2 id="st-b" className="staff-group">فعّالون</h2><ul className="staff-list">{active.map((s) => <Card key={s.id} s={s} now={now} />)}</ul></section>}
      {off.length > 0 && (
        <details className="staff-off">
          <summary className="staff-group">معطَّلون ({off.length})</summary>
          <ul className="staff-list">{off.map((s) => <Card key={s.id} s={s} now={now} />)}</ul>
        </details>
      )}
      <p className="staff-me">أنت: {me.name} · {ROLE_NAMES[me.role]} — <Link href="/admin/password">كلمة مروري</Link></p>
    </main>
  )
}
