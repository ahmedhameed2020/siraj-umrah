import Link from 'next/link'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'
import { MIN_PASSWORD_LENGTH, ROLES, ROLE_NAMES, listStaff } from '@/lib/staff'
import { PERMS, PERM_NAMES, permissionsOf, roleDefaults } from '@/lib/permissions'

export const dynamic = 'force-dynamic'
const DONE: Record<string, string> = {
  added: 'أُضيف الحساب. أعطِ صاحبه البريد وكلمة المرور المؤقتة، وسيُطلب منه تغييرها عند أول دخول.',
  active: 'تم تحديث حالة الحساب.', role: 'تم تغيير الصلاحية.', perms: 'تم حفظ صلاحيات التأشيرات.', reset: 'تم تعيين كلمة مرور مؤقتة جديدة.',
}
const ERRORS: Record<string, string> = {
  email_taken: 'هذا البريد مسجّل لحساب آخر.', name: 'اكتب الاسم.', email: 'اكتب بريدًا إلكترونيًّا صحيحًا.', role: 'اختر الصلاحية.',
  password: `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`, invalid: `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
  self: 'لا يمكنك تعديل حسابك من هنا.', last_admin: 'لا بد أن يبقى مدير واحد فعّال على الأقل.', not_found: 'الحساب غير موجود.',
}
const ROLE_NOTES = 'المدير: كل شيء، ومنه إدارة الحسابات. موظف الحجز: تأكيد الدفع وتعديل المبلغ وتوزيع الغرف. مشرف الرحلة: يطّلع فقط.'

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  const me = await requireStaff(db, ['admin'])
  const [staff, flash] = await Promise.all([listStaff(db), searchParams])
  const held = new Map(await Promise.all(staff.map(async (s) => [s.id, await permissionsOf(db, s)] as const)))
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div><h1 className="h">الموظفون</h1><p>{ROLE_NOTES}</p></div></header>
      {flash.done && DONE[flash.done] && <p className="adm-ok" role="status">{DONE[flash.done]}</p>}
      {flash.error && ERRORS[flash.error] && <p className="reg-warn" role="alert">{ERRORS[flash.error]}</p>}

      {staff.map((s) => (
        <section key={s.id} className={`adm-person${s.active ? '' : ' off'}`}>
          <h2>{s.name} <small>{ROLE_NAMES[s.role]}{s.id === me.id ? ' · أنت' : ''}{s.active ? '' : ' · معطَّل'}{s.must_change ? ' · لم يغيّر كلمة المرور المؤقتة بعد' : ''}</small></h2>
          <p className="reg-hint" dir="ltr" style={{ textAlign: 'right' }}>{s.email}</p>
          {s.id !== me.id && (
            <div className="adm-staff-actions">
              <form method="post" action="/admin/do/staff-role">
                <input type="hidden" name="staffId" value={s.id} />
                <select name="role" defaultValue={s.role} aria-label="الصلاحية">{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}</select>
                <button className="back" type="submit">حفظ الصلاحية</button>
              </form>
              {s.role !== 'admin' && s.active ? (
                <form method="post" action="/admin/do/staff-perms" className="perm-form">
                  <input type="hidden" name="staffId" value={s.id} />
                  <fieldset>
                    <legend>صلاحيات التأشيرات <small>لا تفتح أي شيء من المالية</small></legend>
                    <div className="chips">
                      {PERMS.map((p) => (
                        <label key={p} className="chip-check" title={roleDefaults(s.role).has(p) ? 'ضمن دوره' : PERM_NAMES[p]}><input type="checkbox" name="perm" value={p} defaultChecked={held.get(s.id)?.has(p)} disabled={roleDefaults(s.role).has(p)} /><span>{PERM_NAMES[p]}</span></label>
                      ))}
                    </div>
                  </fieldset>
                  <button className="back" type="submit">حفظ صلاحيات التأشيرات</button>
                </form>
              ) : null}
              <form method="post" action="/admin/do/staff-reset">
                <input type="hidden" name="staffId" value={s.id} />
                <input name="password" type="text" dir="ltr" autoComplete="off" minLength={MIN_PASSWORD_LENGTH} placeholder="كلمة مرور مؤقتة جديدة" aria-label="كلمة مرور مؤقتة جديدة" required />
                <button className="back" type="submit">تعيين</button>
              </form>
              <form method="post" action="/admin/do/staff-active">
                <input type="hidden" name="staffId" value={s.id} />
                <input type="hidden" name="active" value={s.active ? '0' : '1'} />
                <button className={`back${s.active ? ' danger' : ''}`} type="submit">{s.active ? 'تعطيل الحساب' : 'تفعيل الحساب'}</button>
              </form>
            </div>
          )}
        </section>
      ))}

      <form method="post" action="/admin/do/staff-add" className="adm-form" style={{ marginTop: 18 }}>
        <h2>إضافة حساب</h2>
        <label className="f">الاسم<input name="name" type="text" autoComplete="off" required /></label>
        <label className="f">البريد الإلكتروني<input name="email" type="email" dir="ltr" autoComplete="off" required /></label>
        <label className="f">الصلاحية
          <select name="role" defaultValue="booking">{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}</select>
        </label>
        <label className="f">كلمة مرور مؤقتة <small>{MIN_PASSWORD_LENGTH} أحرف على الأقل، تعطيها له ويغيّرها عند أول دخول</small>
          <input name="password" type="text" dir="ltr" autoComplete="off" minLength={MIN_PASSWORD_LENGTH} required />
        </label>
        <button className="btn" type="submit">إضافة الحساب</button>
      </form>
    </main>
  )
}
