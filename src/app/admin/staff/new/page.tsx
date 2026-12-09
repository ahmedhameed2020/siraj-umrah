import Link from 'next/link'
import { PasswordField } from '@/components/StaffPassword'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'
import { MIN_PASSWORD_LENGTH, ROLES, ROLE_NAMES } from '@/lib/staff'
import { ROLE_HINTS, STAFF_ERRORS } from '../roles'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إضافة موظف' }

export default async function NewStaff({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const { error } = await searchParams
  return (
    <main className="adm-main staff-page">
      <Link className="adm-link adm-back" href="/admin/staff">→ الموظفون</Link>
      <header className="adm-top"><div><h1 className="h">إضافة موظف</h1><p>يدخل بالبريد وكلمة مرور مؤقتة، ويغيّرها عند أول دخول.</p></div></header>
      {error && <p className="reg-warn" role="alert">{STAFF_ERRORS[error] ?? STAFF_ERRORS.invalid}</p>}
      <form method="post" action="/admin/do/staff-add" className="adm-form">
        <label className="f">الاسم<input name="name" type="text" autoComplete="off" required /></label>
        <label className="f">البريد الإلكتروني<input name="email" type="email" dir="ltr" autoComplete="off" required /></label>
        <label className="f">الجوال <small>اختياري، لإرسال بيانات الدخول على واتساب</small><input name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="off" placeholder="+974" /></label>
        <fieldset className="staff-roles">
          <legend>الدور</legend>
          {ROLES.map((r) => (
            <label key={r} className="staff-role-option"><input type="radio" name="role" value={r} defaultChecked={r === 'booking'} required /><span><b>{ROLE_NAMES[r]}</b><small>{ROLE_HINTS[r]}</small></span></label>
          ))}
        </fieldset>
        <div className="f">كلمة المرور المؤقتة <small>وُلِّدت تلقائيًا، {MIN_PASSWORD_LENGTH} أحرف على الأقل</small><PasswordField minLength={MIN_PASSWORD_LENGTH} /></div>
        <button className="btn" type="submit">إضافة الموظف</button>
      </form>
    </main>
  )
}
