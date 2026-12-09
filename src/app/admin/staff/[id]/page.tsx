import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ConfirmSubmit } from '@/components/ConfirmSubmit'
import { PasswordField, PasswordReveal } from '@/components/StaffPassword'
import { MAX_FAILED_LOGINS } from '@/lib/auth'
import { getDb } from '@/lib/env'
import { qatarStamp, showPhone, sinceLabel } from '@/lib/format'
import { PERMS, PERM_NAMES, permissionsOf, roleDefaults } from '@/lib/permissions'
import { requireStaff } from '@/lib/session'
import { MIN_PASSWORD_LENGTH, ROLES, ROLE_NAMES, getStaffMember, isLocked, staffActivity } from '@/lib/staff'
import { ROLE_HINTS, STAFF_ERRORS } from '../roles'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'حساب موظف' }

const DONE: Record<string, string> = {
  added: 'أُضيف الحساب. أعطه البريد وكلمة المرور المؤقتة، وسيُطلب منه تغييرها عند أول دخول.',
  details: 'حُفظت البيانات.', access: 'حُفظ الدور والصلاحيات. إن كان داخلًا فسيرى التغيير في صفحته التالية.',
  unlock: 'فُكّ القفل، ويستطيع الدخول الآن.', reset: 'عُيِّنت كلمة مرور مؤقتة جديدة، وخرج من أجهزته.',
  active: 'تم تحديث حالة الحساب.', role: 'تم تغيير الدور.',
}

export default async function StaffMemberPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string; all?: string }> }) {
  const db = await getDb()
  const me = await requireStaff(db, ['admin'])
  const { id } = await params
  if (id === me.id) redirect('/admin/staff')
  const s = await getStaffMember(db, id)
  if (!s) notFound()
  const { done, error, all } = await searchParams
  const now = new Date()
  const locked = isLocked(s, now)
  const [held, activity] = await Promise.all([permissionsOf(db, s), staffActivity(db, s.id, all ? 200 : 30)])
  const base = roleDefaults(s.role)
  const fresh = done === 'added' || done === 'reset'

  return (
    <main className="adm-main staff-page">
      <Link className="adm-link adm-back" href="/admin/staff">→ الموظفون</Link>
      <header className="adm-top staff-head">
        <div>
          <h1 className="h">{s.name}</h1>
          <p>{ROLE_NAMES[s.role]}{!s.active ? ' · معطَّل' : ''}</p>
        </div>
        {s.active ? (locked ? <span className="staff-flag danger">مقفول حتى {qatarStamp(s.locked_until!)}</span>
          : s.must_change ? <span className="staff-flag warn">لم يغيّر كلمة المرور المؤقتة</span> : null)
          : <span className="staff-flag">معطَّل</span>}
      </header>
      {done && DONE[done] && <p className="adm-ok" role="status">{DONE[done]}</p>}
      {error && <p className="reg-warn" role="alert">{STAFF_ERRORS[error] ?? STAFF_ERRORS.invalid}</p>}
      {fresh && <PasswordReveal name={s.name} email={s.email} phone={s.phone} />}

      <form method="post" action="/admin/do/staff-details" className="adm-form staff-sec">
        <h2>البيانات</h2>
        <input type="hidden" name="staffId" value={s.id} />
        <label className="f">الاسم<input name="name" type="text" defaultValue={s.name} autoComplete="off" required /></label>
        <label className="f">البريد الإلكتروني <small>يدخل به إلى اللوحة</small><input name="email" type="email" dir="ltr" defaultValue={s.email} autoComplete="off" required /></label>
        <label className="f">الجوال <small>اختياري</small><input name="phone" type="tel" dir="ltr" inputMode="tel" defaultValue={s.phone ? showPhone(s.phone) : ''} autoComplete="off" placeholder="+974" /></label>
        <div><button className="back" type="submit">حفظ البيانات</button></div>
      </form>

      <form method="post" action="/admin/do/staff-access" className="adm-form staff-sec">
        <h2>الدور والصلاحيات</h2>
        <input type="hidden" name="staffId" value={s.id} />
        <fieldset className="staff-roles">
          <legend>الدور</legend>
          {ROLES.map((r) => (
            <label key={r} className="staff-role-option"><input type="radio" name="role" value={r} defaultChecked={r === s.role} /><span><b>{ROLE_NAMES[r]}</b><small>{ROLE_HINTS[r]}</small></span></label>
          ))}
        </fieldset>
        {s.role === 'admin' ? <p className="staff-note">المدير يملك كل صلاحيات التأشيرات.</p> : (
          <fieldset className="staff-perms">
            <legend>صلاحيات التأشيرات <small>لا شيء هنا يفتح المالية</small></legend>
            <div className="chips">
              {PERMS.map((p) => base.has(p)
                ? <span key={p} className="staff-perm locked" title="تأتي مع دوره"><span aria-hidden="true">🔒</span> {PERM_NAMES[p]}</span>
                : <label key={p} className="staff-perm"><input type="checkbox" name="perm" value={p} defaultChecked={held.has(p)} /><span>{PERM_NAMES[p]}{held.has(p) ? <em> · إضافية</em> : null}</span></label>)}
            </div>
            <small className="staff-note">المقفولة 🔒 تأتي مع الدور، والمعلَّمة تُمنح له إضافةً.</small>
          </fieldset>
        )}
        <div>
          {s.role === 'admin'
            ? <ConfirmSubmit className="back" label="حفظ الدور والصلاحيات" title={`إنزال ${s.name} من «مدير»؟`}
                body="سيفقد فورًا الاطلاع على المال وإدارة الحسابات، ويسري ذلك على كل أجهزته." confirm="نعم، غيّر الدور" unlessField={{ name: 'role', value: 'admin' }} />
            : <button className="back" type="submit">حفظ الدور والصلاحيات</button>}
        </div>
      </form>

      <section className="adm-form staff-sec" aria-labelledby="st-login">
        <h2 id="st-login">الدخول</h2>
        <p className="staff-note">آخر دخول: {s.last_login_at ? `${qatarStamp(s.last_login_at)} (${sinceLabel(s.last_login_at, now)})` : 'لم يُسجَّل له دخول بعد'}</p>
        {locked && (
          <form method="post" action="/admin/do/staff-unlock" className="staff-lock">
            <input type="hidden" name="staffId" value={s.id} />
            <span>مقفول بعد {MAX_FAILED_LOGINS} محاولات خاطئة، حتى {qatarStamp(s.locked_until!)}.</span>
            <button className="back danger" type="submit">فك القفل</button>
          </form>
        )}
        {s.active ? (
          <details className="staff-reset">
            <summary className="btn">كلمة مرور مؤقتة جديدة</summary>
            <form method="post" action="/admin/do/staff-reset">
              <input type="hidden" name="staffId" value={s.id} />
              <p className="staff-note">نسي كلمة المرور؟ عيّن له مؤقتة، فيخرج من أجهزته ويغيّرها عند الدخول.</p>
              <PasswordField minLength={MIN_PASSWORD_LENGTH} />
              <div><button className="btn" type="submit">تعيين كلمة المرور</button></div>
            </form>
          </details>
        ) : <p className="staff-note">فعّل الحساب أولًا لتعيين كلمة مرور.</p>}
      </section>

      <section className="adm-form staff-sec" aria-labelledby="st-log">
        <h2 id="st-log">سجل النشاط</h2>
        {activity.length ? (
          <ol className="staff-log">
            {activity.map((a, i) => <li key={i}><span>{a.text}{a.by ? <small> — بواسطة {a.by}</small> : null}</span><time dateTime={a.at}>{qatarStamp(a.at)}</time></li>)}
          </ol>
        ) : <p className="staff-note">لا نشاط مسجّل بعد.</p>}
        {!all && activity.length >= 30 && <Link className="adm-link" href={`/admin/staff/${s.id}?all=1#st-log`}>عرض الكل</Link>}
      </section>

      <section className="adm-form staff-sec staff-danger" aria-labelledby="st-danger">
        <h2 id="st-danger">منطقة الخطر</h2>
        <form method="post" action="/admin/do/staff-active">
          <input type="hidden" name="staffId" value={s.id} />
          <input type="hidden" name="active" value={s.active ? '0' : '1'} />
          {s.active ? (
            <>
              <p className="staff-note">التعطيل يُخرجه فورًا من كل أجهزته ويمنعه من الدخول. لا يُحذف شيء من عمله.</p>
              <ConfirmSubmit className="back danger" danger label="تعطيل الحساب…" title={`تعطيل حساب ${s.name}؟`}
                body="سيخرج فورًا من كل أجهزته ولن يستطيع الدخول. لا يُحذف شيء من عمله، ويمكنك تفعيله لاحقًا." confirm="نعم، عطّل الحساب" />
            </>
          ) : (
            <>
              <p className="staff-note">الحساب معطَّل. التفعيل يعيد له الدخول بكلمة مروره الحالية.</p>
              <button className="back" type="submit">تفعيل الحساب</button>
            </>
          )}
        </form>
      </section>
    </main>
  )
}
