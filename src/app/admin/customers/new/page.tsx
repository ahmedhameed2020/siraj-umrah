import { Field, Notice, PageHead, Section } from '@/components/form/Form'
import { SaveBar } from '@/components/form/FormClient'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إضافة رقم' }

export default async function NewCustomer({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const { error } = await searchParams
  return (
    <main className="adm-main crm-page">
      <PageHead back={{ href: '/admin/customers', label: 'العملاء' }} title="إضافة رقم" sub="لمن اتصل بالمكتب أو سأل من رقم جديد. إن كان الرقم موجودًا تفتح صفحته." />
      {error && <Notice tone="bad">رقم الجوال غير مكتمل.</Notice>}
      <form method="post" action="/admin/do/crm-add" className="fx-form">
        <Section title="الرقم" hint="الجوال وحده يكفي؛ الباقي اختياري.">
          <Field label="الجوال" size="m"><input name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="+974" required autoComplete="off" /></Field>
          <Field label="الاسم" hint="اختياري"><input name="name" type="text" autoComplete="off" /></Field>
          <Field label="ملاحظة" hint="اختياري، للمكتب فقط"><textarea name="note" rows={3} maxLength={500} /></Field>
        </Section>
        <SaveBar label="إضافة" alwaysOn />
      </form>
    </main>
  )
}
