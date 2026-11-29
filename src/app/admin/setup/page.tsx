import { redirect } from 'next/navigation'
import { getDb } from '@/lib/env'
import { MIN_PASSWORD_LENGTH, hasStaff } from '@/lib/staff'

export const dynamic = 'force-dynamic'
const ERRORS: Record<string, string> = {
  mismatch: 'كلمتا المرور غير متطابقتين.',
  name: 'اكتب اسمك.',
  email: 'اكتب بريدًا إلكترونيًّا صحيحًا.',
  password: `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
}

export default async function AdminSetup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await hasStaff(await getDb())) redirect('/admin/login')
  const error = ERRORS[(await searchParams).error ?? '']
  return (
    <main className="adm-auth">
      <img src="/media/emblem.jpg" alt="" width={72} height={75} />
      <h1 className="h">إنشاء حساب مدير الحملة</h1>
      <p className="reg-hint">هذه الصفحة تعمل مرة واحدة فقط. بعد إنشاء الحساب تُغلق نهائيًّا.</p>
      {error && <p className="reg-warn" role="alert">{error}</p>}
      <form method="post" action="/admin/do/setup" className="step">
        <label className="f">الاسم<input name="name" type="text" autoComplete="name" required /></label>
        <label className="f">البريد الإلكتروني<input name="email" type="email" dir="ltr" autoComplete="username" required /></label>
        <label className="f">كلمة المرور <small>{MIN_PASSWORD_LENGTH} أحرف على الأقل</small><input name="password" type="password" dir="ltr" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required /></label>
        <label className="f">أعد كتابة كلمة المرور<input name="password2" type="password" dir="ltr" autoComplete="new-password" required /></label>
        <button className="btn" type="submit">إنشاء الحساب والدخول</button>
      </form>
    </main>
  )
}
