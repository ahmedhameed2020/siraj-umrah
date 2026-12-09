import Link from 'next/link'
import { MessageEditor } from '@/components/MessageEditor'
import { Notice, PageHead } from '@/components/form/Form'
import { getDb } from '@/lib/env'
import { PLACEHOLDERS, getTemplates, type MessageKey } from '@/lib/messages'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'رسائل واتساب' }

/** The messages in the order a booking meets them. */
const STAGES: { title: string; keys: MessageKey[] }[] = [
  { title: 'الحجز والدفع', keys: ['confirm', 'pay_reminder'] },
  { title: 'المستندات', keys: ['docs_missing', 'doc_unclear'] },
  { title: 'التأشيرة والسفر', keys: ['visa_issued', 'gathering', 'bus_info'] },
  { title: 'بعد الرحلة', keys: ['review'] },
]

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string; m?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [templates, q] = await Promise.all([getTemplates(db), searchParams])
  const current = templates.find((t) => t.key === q.m) ?? templates.find((t) => t.key === 'confirm') ?? templates[0]
  const edited = templates.filter((t) => t.custom).length

  return (
    <main className="adm-main">
      <PageHead title="رسائل واتساب" sub={`الرسائل الجاهزة التي يرسلها الموظف من صفحة الحجز بضغطة. ${edited ? `عدّلت ${edited} من ${templates.length}.` : 'كلها بنصها الأصلي.'}`} />
      {q.done && <Notice tone="ok">{q.done === 'reset' ? 'رجعت الرسالة إلى نصها الأصلي.' : 'حُفظت الرسالة.'}</Notice>}
      {q.error && <Notice tone="bad">الرسالة فارغة أو أطول من 1200 حرف.</Notice>}
      <div className="msg-layout">
        <nav className="msg-list" aria-label="الرسائل">
          {STAGES.map((s) => (
            <div key={s.title}>
              <small>{s.title}</small>
              {s.keys.map((k) => templates.find((t) => t.key === k)).filter((t) => !!t).map((t) => (
                <Link key={t.key} href={`/admin/messages?m=${t.key}`} className={t.key === current.key ? 'on' : undefined} aria-current={t.key === current.key ? 'page' : undefined}>
                  <span>{t.name}</span>{t.custom && <i aria-label="معدّلة" />}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <MessageEditor key={current.key} msgKey={current.key} name={current.name} body={current.body} custom={current.custom} placeholders={PLACEHOLDERS} max={1200} />
      </div>
    </main>
  )
}
