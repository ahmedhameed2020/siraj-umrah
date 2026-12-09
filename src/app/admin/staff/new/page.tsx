import { Field, Notice, PageHead } from '@/components/form/Form'
import { Wizard } from '@/components/form/Wizard'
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
      <PageHead back={{ href: '/admin/staff', label: 'الموظفون' }} title="إضافة موظف" sub="يدخل بالبريد وكلمة مرور مؤقتة، ويغيّرها عند أول دخول." />
      {error && <Notice tone="bad">{STAFF_ERRORS[error] ?? STAFF_ERRORS.invalid}</Notice>}
      <form method="post" action="/admin/do/staff-add">
        <Wizard mode="create" submitLabel="إضافة الموظف" steps={[
          { id: 'who', title: 'بياناته', hint: 'البريد هو اسم الدخول. الجوال لإرسال بيانات الدخول على واتساب.', content: <>
            <Field label="الاسم"><input name="name" type="text" autoComplete="off" required /></Field>
            <Field label="البريد الإلكتروني"><input name="email" type="email" dir="ltr" autoComplete="off" required /></Field>
            <Field label="الجوال" hint="اختياري" size="m"><input name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="off" placeholder="+974" /></Field>
          </> },
          { id: 'role', title: 'الدور', hint: 'يحدّد ما يراه ويفعله. يُغيَّر لاحقًا من صفحته.', content: (
            <fieldset className="staff-roles">
              <legend className="sr-only">الدور</legend>
              {ROLES.map((r) => (
                <label key={r} className="staff-role-option"><input type="radio" name="role" value={r} defaultChecked={r === 'booking'} required /><span><b>{ROLE_NAMES[r]}</b><small>{ROLE_HINTS[r]}</small></span></label>
              ))}
            </fieldset>
          ) },
          { id: 'pass', title: 'كلمة المرور', hint: `وُلِّدت تلقائيًا، ${MIN_PASSWORD_LENGTH} أحرف على الأقل. تظهر لك مرة بعد الحفظ لترسلها له.`, content: (
            <Field as="div" label="كلمة المرور المؤقتة"><PasswordField minLength={MIN_PASSWORD_LENGTH} /></Field>
          ) },
        ]} />
      </form>
    </main>
  )
}
