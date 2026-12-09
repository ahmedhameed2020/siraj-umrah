import Link from 'next/link'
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
      <Link className="adm-link adm-back" href="/admin/customers">→ العملاء</Link>
      <header className="adm-top"><div><h1 className="h">إضافة رقم</h1><p>لمن اتصل بالمكتب أو سأل من رقم جديد. إن كان الرقم موجودًا تفتح صفحته.</p></div></header>
      {error && <p className="reg-warn" role="alert">رقم الجوال غير مكتمل.</p>}
      <form method="post" action="/admin/do/crm-add" className="adm-form">
        <label className="f">الجوال<input name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="+974" required autoComplete="off" /></label>
        <label className="f">الاسم <small>اختياري</small><input name="name" type="text" autoComplete="off" /></label>
        <label className="f">ملاحظة <small>اختياري</small><textarea name="note" rows={2} maxLength={500} /></label>
        <button className="btn" type="submit">إضافة</button>
      </form>
    </main>
  )
}
