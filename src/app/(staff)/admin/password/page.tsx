import Link from 'next/link'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'
import { MIN_PASSWORD_LENGTH } from '@/lib/staff'

export const dynamic = 'force-dynamic'
const ERRORS: Record<string, string> = {
  mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
  wrong: 'كلمة المرور الحالية غير صحيحة.',
  locked: 'محاولات خاطئة كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى.',
  invalid: `كلمة المرور الجديدة ${MIN_PASSWORD_LENGTH} أحرف على الأقل، ومختلفة عن الحالية.`,
}

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const staff = await requireStaff(await getDb(), undefined, { allowMustChange: true })
  const error = ERRORS[(await searchParams).error ?? '']
  return (
    <main className="adm-auth">
      <h1 className="h">{staff.must_change ? 'اختر كلمة مرور خاصة بك' : 'تغيير كلمة المرور'}</h1>
      {staff.must_change ? <p className="reg-hint">أهلًا {staff.name}. كلمة المرور التي استلمتها مؤقتة، استبدلها الآن بواحدة لا يعرفها غيرك.</p> : null}
      {error && <p className="reg-warn" role="alert">{error}</p>}
      <form method="post" action="/admin/do/password" className="step">
        <label className="f">كلمة المرور الحالية<input name="current" type="password" dir="ltr" autoComplete="current-password" required /></label>
        <label className="f">الجديدة <small>{MIN_PASSWORD_LENGTH} أحرف على الأقل</small><input name="next" type="password" dir="ltr" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required /></label>
        <label className="f">أعد كتابة الجديدة<input name="next2" type="password" dir="ltr" autoComplete="new-password" required /></label>
        <button className="btn" type="submit">حفظ</button>
      </form>
      {!staff.must_change && <Link className="adm-link" href="/admin">→ رجوع</Link>}
    </main>
  )
}
