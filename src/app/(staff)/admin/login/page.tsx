import { redirect } from 'next/navigation'
import { getDb } from '@/lib/env'
import { getStaff } from '@/lib/session'
import { hasStaff } from '@/lib/staff'

export const dynamic = 'force-dynamic'
const ERRORS: Record<string, string> = {
  wrong: 'البريد أو كلمة المرور غير صحيحة.',
  locked: 'محاولات كثيرة خاطئة. انتظر 15 دقيقة ثم حاول مرة أخرى.',
}

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  if (!(await hasStaff(db))) redirect('/admin/setup')
  if (await getStaff(db)) redirect('/admin')
  const error = ERRORS[(await searchParams).error ?? '']
  return (
    <main className="adm-auth">
      <img src="/media/emblem.jpg" alt="" width={72} height={75} />
      <h1 className="h">دخول الموظفين</h1>
      <p className="adm-auth-sub">حملة سراج الحرمين</p>
      {error && <p className="reg-warn" role="alert">{error}</p>}
      <form method="post" action="/admin/do/login" className="step">
        <label className="f">البريد الإلكتروني<input name="email" type="email" dir="ltr" autoComplete="username" required /></label>
        <label className="f">كلمة المرور<input name="password" type="password" dir="ltr" autoComplete="current-password" required /></label>
        <button className="btn" type="submit">دخول</button>
      </form>
      <details className="adm-install">
        <summary>أضِف اللوحة إلى شاشة جوالك</summary>
        <p><b>آيفون:</b> من سفاري اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».</p>
        <p><b>أندرويد:</b> من قائمة كروم (النقاط الثلاث) اختر «إضافة إلى الشاشة الرئيسية».</p>
        <p>تظهر أيقونة «سراج · الإدارة» وتفتح على اللوحة مباشرة.</p>
      </details>
    </main>
  )
}
