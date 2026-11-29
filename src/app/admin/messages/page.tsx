import Link from 'next/link'
import { getDb } from '@/lib/env'
import { PLACEHOLDERS, getTemplates } from '@/lib/messages'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'رسائل واتساب' }

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [templates, flash] = await Promise.all([getTemplates(db), searchParams])
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div>
        <h1 className="h">رسائل واتساب</h1>
        <p>هذه نصوص الرسائل الجاهزة التي يرسلها الموظف من صفحة الحجز. عدّل الصياغة كما تحب.</p>
      </div></header>
      {flash.done && <p className="adm-ok" role="status">{flash.done === 'reset' ? 'رجعت الرسالة إلى نصها الأصلي.' : 'تم حفظ الرسالة.'}</p>}
      {flash.error && <p className="reg-warn" role="alert">الرسالة فارغة أو أطول من اللازم.</p>}
      <section className="adm-person">
        <h2>كلمات تتبدّل تلقائيًّا</h2>
        <p className="reg-hint">اكتب أيًّا منها بين قوسين كما هي، وتُستبدل ببيانات الحجز عند فتح الرسالة:</p>
        <p className="adm-tokens">{PLACEHOLDERS.map((p) => <code key={p}>{`{${p}}`}</code>)}</p>
      </section>
      {templates.map((t) => (
        <form key={t.key} method="post" action="/admin/do/message-save" className="adm-form">
          <h2>{t.name} {t.custom && <small className="tag paid">معدّلة</small>}</h2>
          <input type="hidden" name="key" value={t.key} />
          <textarea name="body" defaultValue={t.body} rows={6} maxLength={1200} aria-label={t.name} required />
          <div className="adm-row">
            <button className="back" type="submit">حفظ</button>
            {t.custom && <button className="adm-link" type="submit" formAction="/admin/do/message-reset" formNoValidate>رجوع للنص الأصلي</button>}
          </div>
        </form>
      ))}
    </main>
  )
}
